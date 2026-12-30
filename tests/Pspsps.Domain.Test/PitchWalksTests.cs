using System.Text.Json;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class PitchWalksTests
{
    private static readonly Guid Cat = Guid.CreateVersion7();
    private static readonly DateTimeOffset Start = new(2026, 12, 30, 3, 0, 0, TimeSpan.Zero);
    private static readonly Position Middle = new(100, 50);

    private static PitchBall Ball(bool ice) => new(Middle, 10.8, 6.8, ice, Middle);

    // Ticks as the world's grain does until the ball is kicked: how long that took, and where the cat was then.
    private static (double Seconds, Position Cat)? KickedAfter(PitchWalks walks, PitchBall ball, double from = 0)
    {
        for (var tick = 1; tick <= 100; tick++)
        {
            var seconds = from + (tick * 0.1);
            var before = walks.SpotOf(Cat);
            if (walks.Kick(ball, Start.AddSeconds(seconds)))
            {
                return (seconds, walks.SpotOf(Cat) ?? before!.Value);
            }
        }

        return null;
    }

    [TestCase(false, 1.7, 2.0, TestName = "ACatSentToTheBall_KicksItOnceItGetsThere_OnGrass")]
    [TestCase(true, 2.0, 3.2, TestName = "ACatSentToTheBall_KicksItOnceItGetsThere_OnIce")]
    public void ACatSentToTheBall_KicksItOnceItGetsThere(bool ice, double soonest, double latest)
    {
        var (ball, walks) = (Ball(ice), new PitchWalks(_ => ice));

        walks.Send(Cat, new Position(92, 50), Middle, ball, Start);
        Assert.That(ball.Moving, Is.False, "sent, and 8 m away");
        var kicked = KickedAfter(walks, ball);

        Assert.That(kicked, Is.Not.Null);
        Assert.Multiple(() =>
        {
            Assert.That(kicked!.Value.Seconds, Is.InRange(soonest, latest));
            Assert.That(kicked.Value.Cat.DistanceTo(Middle), Is.LessThanOrEqualTo(PitchBall.Reach + 1e-9));
            Assert.That(ball.VelocityX, Is.EqualTo(ball.KickSpeed).Within(1e-9));
        });
    }

    [Test]
    public void ACatSentElsewhereOnItsWay_GoesFromWhereItIs_AndNeverTouchesTheBall()
    {
        var (ball, walks) = (Ball(ice: false), new PitchWalks(_ => false));
        walks.Send(Cat, new Position(92, 50), new Position(108, 50), ball, Start);
        Assert.That(walks.Kick(ball, Start.AddSeconds(1)), Is.False);

        // Its place in the world is the far side of the ball already; it is seen 4 m along.
        walks.Send(Cat, new Position(108, 50), new Position(96, 44), ball, Start.AddSeconds(1));

        Assert.That(walks.SpotOf(Cat)!.Value.DistanceTo(new Position(96, 50)), Is.LessThan(1e-6));
        Assert.That(KickedAfter(walks, ball, 1), Is.Null);
        Assert.That(walks.Count, Is.Zero, "it got there");
    }

    [Test]
    public void ACatThatLeft_KicksNothing()
    {
        var (ball, walks) = (Ball(ice: true), new PitchWalks(_ => true));
        walks.Send(Cat, new Position(92, 50), Middle, ball, Start);

        walks.Forget(Cat);

        Assert.That(KickedAfter(walks, ball), Is.Null);
    }

    [Test]
    public void OnIce_ThePuckGoesTheWayTheCatWasSent_NotTheWayItStillSlides()
    {
        var (ball, walks) = (Ball(ice: true), new PitchWalks(_ => true));
        walks.Send(Cat, new Position(97, 46), new Position(97, 52), ball, Start);
        walks.Kick(ball, Start.AddSeconds(1));
        var at = walks.SpotOf(Cat)!.Value;

        // Turned east through the puck while it still slides north.
        var target = new Position(103, 50);
        walks.Send(Cat, default, target, ball, Start.AddSeconds(1));
        var kicked = KickedAfter(walks, ball, 1);

        Assert.That(kicked, Is.Not.Null);
        Assert.That(ball.VelocityZ / ball.VelocityX, Is.EqualTo((target.Z - at.Z) / (target.X - at.X)).Within(1e-6));
    }

    [Test]
    public void APuckThatComesBackOffTheBoards_IsNotSentOutAgain_ByACatThatSlidesToAStop()
    {
        var puck = new PitchBall(Middle, 10.8, 6.8, true, new Position(108.8, 53));
        var walks = new PitchWalks(_ => true);
        walks.Send(Cat, new Position(103, 53), puck.Position, puck, Start);
        var kicks = 0;

        for (var tick = 1; tick <= 100; tick++)
        {
            puck.Step(0.1);
            kicks += walks.Kick(puck, Start.AddSeconds(tick * 0.1)) ? 1 : 0;
        }

        Assert.That(kicks, Is.EqualTo(1));
        Assert.That(walks.Count, Is.Zero);
    }

    [Test]
    public void ACatTurnedAwayAsItTouchesTheBall_HasKickedIt()
    {
        var (ball, walks) = (Ball(ice: false), new PitchWalks(_ => false));
        walks.Send(Cat, new Position(95, 50), new Position(105, 50), ball, Start);
        Assert.That(walks.Kick(ball, Start.AddSeconds(1)), Is.False, "1 m short of it");

        var kicked = walks.Send(Cat, default, new Position(99.3, 44), ball, Start.AddSeconds(1.09));

        Assert.That(kicked, Is.True);
        Assert.That(ball.VelocityX, Is.EqualTo(ball.KickSpeed).Within(1e-9), "the way it was going");
    }

    [Test]
    public void ACatThatWalksOnToTheIce_StartsToSlideThere()
    {
        var (ball, walks) = (Ball(ice: true), new PitchWalks(spot => spot.X > 90));
        walks.Send(Cat, new Position(86, 50), new Position(95, 50), ball, Start);

        walks.Kick(ball, Start.AddSeconds(1));
        var edge = walks.SpotOf(Cat)!.Value.X;
        walks.Kick(ball, Start.AddSeconds(1.5));

        Assert.That(edge, Is.EqualTo(90).Within(0.1));
        Assert.That(walks.SpotOf(Cat)!.Value.X - edge, Is.LessThan(1.2), "2 m on grass");
    }

    /// <summary>ice-walk-cases.json, which the browser's cats slide by as well (iceWalk.test.ts).</summary>
    [Test]
    public void OnIce_ACatSlidesAsTheBrowserDrawsIt()
    {
        using var cases = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "ice-walk-cases.json")));
        Assert.Multiple(() =>
        {
            foreach (var one in cases.RootElement.EnumerateArray())
            {
                (double X, double Z) Of(string name) => (one.GetProperty(name).GetProperty("x").GetDouble(), one.GetProperty(name).GetProperty("z").GetDouble());
                var (velocity, from, to, next) = (Of("velocity"), Of("from"), Of("to"), Of("next"));
                var now = PitchWalks.Slide(new(velocity.X, velocity.Z), new(from.X, from.Z), new(to.X, to.Z), 1.0 / 60);
                Assert.That(Math.Abs(now.X - next.X) + Math.Abs(now.Z - next.Z), Is.LessThan(1e-6), one.ToString());
            }
        });
    }
}
