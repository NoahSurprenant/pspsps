using System.Text.Json;
using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class PitchBallTests
{
    private static readonly Position Middle = new(100, 50);

    private static PitchBall Ball(bool ice = false) => new(Middle, 10.8, 6.8, ice, Middle);

    // A ball 3 m north of the middle line: kicked straight east or west it meets the boards wide of the nets.
    private static PitchBall WideBall(bool ice = false) => new(Middle, 10.8, 6.8, ice, new Position(100, 53));

    [Test]
    public void AStepThroughTheBall_KicksItTheWayTheCatWalks()
    {
        var ball = Ball();

        var kicked = ball.Kick(new Position(98.5, 50), new Position(99.2, 50));

        Assert.Multiple(() =>
        {
            Assert.That(kicked, Is.True);
            Assert.That(ball.VelocityX, Is.EqualTo(ball.KickSpeed).Within(1e-9));
            Assert.That(ball.VelocityZ, Is.Zero);
            Assert.That(ball.Moving, Is.True);
        });
    }

    [Test]
    public void ABallKickedIntoTheEastNet_IsAGoalThere_AndGoesBackToTheMiddleToRest()
    {
        // On grass a kick carries about 3 m: from 2 m short of the east net.
        var ball = new PitchBall(Middle, 10.8, 6.8, false, new Position(109, 50));
        ball.Kick(new Position(107.5, 50), new Position(108.2, 50));

        for (var i = 0; i < 200 && ball.EastGoals == 0; i++)
        {
            ball.Step(0.05);
        }

        Assert.Multiple(() =>
        {
            Assert.That(ball.EastGoals, Is.EqualTo(1));
            Assert.That(ball.WestGoals, Is.Zero);
            Assert.That(ball.Position, Is.EqualTo(new Position(109, 50)), "back where it started");
            Assert.That(ball.Moving, Is.False);
        });
    }

    [Test]
    public void APuckSentIntoTheWestNet_IsAGoalThere()
    {
        var ball = Ball(ice: true);
        ball.Kick(new Position(101.5, 50.3), new Position(100.8, 50.3));

        for (var i = 0; i < 200 && ball.WestGoals == 0; i++)
        {
            ball.Step(0.05);
        }

        Assert.That((ball.WestGoals, ball.EastGoals), Is.EqualTo((1, 0)));
    }

    [Test]
    public void ABallThatReachesTheEndBoardsBesideTheNet_BouncesBack_AndIsNoGoal()
    {
        // From 3 m north of the middle, straight east: it meets the boards wide of the net's mouth.
        var ball = WideBall(ice: true);
        ball.Kick(new Position(98.5, 53), new Position(99.2, 53));

        for (var i = 0; i < 60; i++)
        {
            ball.Step(0.05);
        }

        Assert.Multiple(() =>
        {
            Assert.That((ball.WestGoals, ball.EastGoals), Is.EqualTo((0, 0)));
            Assert.That(ball.VelocityX, Is.Negative, "on its way back from the east boards");
        });
    }

    [Test]
    public void AStepFarFromTheBall_OrAwayFromIt_DoesNotKickIt()
    {
        var ball = Ball();

        Assert.Multiple(() =>
        {
            Assert.That(ball.Kick(new Position(90, 45), new Position(91, 45)), Is.False, "far");
            Assert.That(ball.Kick(new Position(101, 50), new Position(102, 50)), Is.False, "walking away, the ball behind");
            Assert.That(ball.Kick(new Position(99, 50), new Position(99, 50)), Is.False, "standing still");
            Assert.That(ball.Moving, Is.False);
        });
    }

    [Test]
    public void ARollingBall_SlowsToAStopOnGrass_AndLongerOnIce()
    {
        var grass = WideBall();
        var ice = WideBall(ice: true);
        grass.Kick(new Position(99, 53), new Position(99.5, 53));
        ice.Kick(new Position(99, 53), new Position(99.5, 53));

        for (var step = 0; step < 30; step++)
        {
            grass.Step(0.1);
            ice.Step(0.1);
        }

        Assert.Multiple(() =>
        {
            Assert.That(grass.Moving, Is.False, "stopped within three seconds on grass");
            Assert.That(ice.Moving, Is.True, "still gliding on ice");
            Assert.That(Math.Abs(ice.VelocityX), Is.GreaterThan(1), "at a good pace");
        });
    }

    [Test]
    public void ABallHittingTheBoards_BouncesBackSlower_AndStaysOnThePitch()
    {
        var ball = WideBall(ice: true);
        ball.Kick(new Position(99, 53), new Position(99.5, 53));

        for (var step = 0; step < 40; step++)
        {
            ball.Step(0.1);
            Assert.That(Math.Abs(ball.Position.X - Middle.X), Is.LessThanOrEqualTo(10.8 + 1e-9));
        }

        Assert.That(ball.VelocityX, Is.LessThan(0), "it bounced off the far board");
    }

    [Test]
    public void AStillBall_StaysWhereItIs()
    {
        var ball = Ball();

        ball.Step(1);

        Assert.That(ball.Position, Is.EqualTo(Middle));
    }

    private static PitchBall Puck(Position start) => new(Middle, 10.8, 6.8, true, start, PitchBall.RinkCorner);

    /// <summary>How far a spot is past the rounded boards: less than 0 inside them.</summary>
    private static double PastTheBoards(Position spot)
    {
        var (x, z) = (Math.Abs(spot.X - Middle.X) - (10.8 - PitchBall.RinkCorner), Math.Abs(spot.Z - Middle.Z) - (6.8 - PitchBall.RinkCorner));
        return x > 0 && z > 0 ? Math.Sqrt((x * x) + (z * z)) - PitchBall.RinkCorner : Math.Max(x, z) - PitchBall.RinkCorner;
    }

    [Test]
    public void APuckShotAnyWay_StaysInsideTheRoundedBoards_ComesOffThem_AndNeverSticksInACorner()
    {
        Assert.Multiple(() =>
        {
            // From four spots, every five degrees, by ticks of a tenth of a second and by the longest a late one may be.
            foreach (var start in new[] { new Position(100, 53), new Position(107, 47), new Position(93.5, 54.5), new Position(108.5, 54) })
            {
                foreach (var tick in new[] { 0.1, 0.25 })
                {
                    for (var degrees = 0; degrees < 360; degrees += 5)
                    {
                        var puck = Puck(start);
                        var way = (X: Math.Cos(degrees * Math.PI / 180), Z: Math.Sin(degrees * Math.PI / 180));
                        puck.Kick(new Position(start.X - (way.X * 0.3), start.Z - (way.Z * 0.3)), start);
                        var goals = 0;
                        var travelled = 0.0;
                        for (var i = 0; i < 40 && goals == 0; i++)
                        {
                            var before = puck.Position;
                            puck.Step(tick);
                            goals = puck.WestGoals + puck.EastGoals;
                            travelled += goals == 0 ? before.DistanceTo(puck.Position) : 0;
                            Assert.That(PastTheBoards(puck.Position), Is.LessThan(1e-9), $"from {start} at {degrees} degrees");
                        }

                        Assert.That(goals > 0 || travelled > 5, Is.True, $"from {start} at {degrees} degrees it went only {travelled:0.0} m");
                    }
                }
            }
        });
    }

    [Test]
    public void APuckStraightIntoTheMiddleOfAnArc_ComesStraightBack_AtTheBoardsShareOfItsSpeed()
    {
        // Out along the line through the arc's own middle, at 45 degrees.
        var arc = new Position(Middle.X + 5.8, Middle.Z + 1.8);
        var puck = Puck(new Position(arc.X + 3, arc.Z + 3));
        puck.Kick(new Position(arc.X + 2.8, arc.Z + 2.8), new Position(arc.X + 3, arc.Z + 3));

        puck.Step(0.1);

        Assert.Multiple(() =>
        {
            Assert.That(puck.VelocityX, Is.EqualTo(puck.VelocityZ).Within(1e-9));
            Assert.That(Math.Sqrt((puck.VelocityX * puck.VelocityX) + (puck.VelocityZ * puck.VelocityZ)), Is.EqualTo(10 * PitchBall.Bounce * Math.Exp(-0.03)).Within(1e-6));
            Assert.That(puck.VelocityX, Is.Negative, "back towards the ice");
        });
    }

    [Test]
    public void OnTheRoundedRink_AShotIntoEitherNet_StillScores()
    {
        var (east, west) = (Puck(Middle), Puck(Middle));
        east.Kick(new Position(99, 50.4), new Position(100, 50.4));
        west.Kick(new Position(101, 49.6), new Position(100, 49.6));
        for (var i = 0; i < 40; i++)
        {
            east.Step(0.1);
            west.Step(0.1);
        }

        Assert.That((east.EastGoals, east.WestGoals, west.EastGoals, west.WestGoals), Is.EqualTo((1, 0, 0, 1)));
    }

    /// <summary>pitch-boards-cases.json, which the browser holds its drawn puck to as well (iceWalk.test.ts).</summary>
    [Test]
    public void TheBoards_HoldTheBallWhereTheBrowserDrawsThem()
    {
        using var cases = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "pitch-boards-cases.json")));
        Assert.Multiple(() =>
        {
            foreach (var one in cases.RootElement.EnumerateArray())
            {
                Position Spot(string name) => new(Middle.X + one.GetProperty(name).GetProperty("x").GetDouble(), Middle.Z + one.GetProperty(name).GetProperty("z").GetDouble());
                var ball = new PitchBall(Middle, 10.8, 6.8, true, Spot("at"), one.GetProperty("corner").GetDouble());
                ball.Kick(Spot("at") with { X = Spot("at").X - 0.1 }, Spot("at"));
                ball.Step(0);
                Assert.That(ball.Position.DistanceTo(Spot("inside")), Is.LessThan(1e-5), one.ToString());
            }
        });
    }

    [Test]
    public void ARoomsProps_SayItsBallAndItsBoards()
    {
        static Prop At(string kind) => new(kind, new Position(1, 0), 0.4);
        static PitchBall? Of(params Prop[] props) => PitchBall.Of(new RoomDefinition("r", "Rink", 24, 16, new Position(0, 0), 10) { Props = props }, spot => new Position(spot.X + 50, spot.Z + 9));
        // Straight up from beside an arc's end: square boards let it to 6.8 m, rounded ones stop it on the arc.
        static double Corner(PitchBall ball)
        {
            for (var i = 0; i < 8; i++)
            {
                ball.Kick(new Position(ball.Position.X - 0.2, ball.Position.Z - 0.2), ball.Position);
                ball.Step(0.25);
            }

            return Math.Max(ball.Position.X - 50, 0);
        }

        Assert.Multiple(() =>
        {
            Assert.That(Of(At(PropKinds.Bench)), Is.Null);
            Assert.That(Of(At(PropKinds.PitchBall))!.Position, Is.EqualTo(new Position(51, 9)));
            Assert.That(Of(At(PropKinds.PitchBall))!.Drag, Is.EqualTo(2.2), "grass");
            Assert.That(Of(At(PropKinds.Puck), At(PropKinds.IcePatch), At(PropKinds.RinkBoard))!.Drag, Is.EqualTo(0.3), "ice");
            Assert.That(Corner(Of(At(PropKinds.Puck), At(PropKinds.IcePatch), At(PropKinds.RinkBoard))!), Is.EqualTo(10.8).Within(1e-6), "the boards before: into the square corner");
            Assert.That(Corner(Of(At(PropKinds.Puck), At(PropKinds.IcePatch), At(PropKinds.Rink2BoardBack))!), Is.LessThan(9.8), "the rounded ones: held on the arc");
        });
    }
}
