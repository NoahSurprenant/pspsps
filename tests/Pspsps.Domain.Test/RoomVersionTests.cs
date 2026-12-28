using Pspsps.Domain.Rooms;

namespace Pspsps.Domain.Test;

public sealed class RoomVersionTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 20, 12, 0, 0, TimeSpan.Zero);

    private static readonly RoomLayout Layout = RoomLayout.Of(RoomCatalog.Find("shop")!);

    [Test]
    public void ADraft_KeepsItsOverlays_ReplacingOneOfTheSameId_AndOnlyWhileItIsADraft()
    {
        var window = new OverlayWindow(Now, Now.AddDays(1));
        var draft = RoomVersion.Draft("shop", 2, Layout, Guid.NewGuid(), Now);

        draft.SetOverlay(new RoomOverlay("a", "shop", "First", window));
        draft.SetOverlay(new RoomOverlay("a", "shop", "Second", window));
        draft.SetOverlay(new RoomOverlay("b", "shop", "Other", window));

        Assert.Multiple(() =>
        {
            Assert.That(draft.Overlays!.Brings.Select(o => o.Name), Is.EquivalentTo(new[] { "Second", "Other" }));
            Assert.That(() => draft.SetOverlay(new RoomOverlay("c", "cafe", "Elsewhere", window)), Throws.TypeOf<DomainException>());
            Assert.That(draft.LeaveOverlay("a"), Is.True);
            Assert.That(draft.LeaveOverlay("a"), Is.False);
            Assert.That(draft.LeaveOverlay("b"), Is.True);
            Assert.That(draft.Overlays, Is.Null);
        });

        draft.SetOverlay(new RoomOverlay("a", "shop", "First", window));
        draft.Publish(Now);

        Assert.That(() => draft.SetOverlay(new RoomOverlay("z", "shop", "Late", window)), Throws.TypeOf<DomainException>());
    }

    [Test]
    public void ADraft_CanBeEditedAndThenPublished_AndThenOnlyReplaced()
    {
        var draft = RoomVersion.Draft("shop", 2, Layout, Guid.NewGuid(), Now);
        var edited = Layout with { Name = "The Shop" };

        draft.Edit(edited);
        draft.Publish(Now.AddHours(1));

        Assert.Multiple(() =>
        {
            Assert.That(draft.State, Is.EqualTo(RoomVersionState.Published));
            Assert.That(draft.Layout, Is.EqualTo(edited));
            Assert.That(draft.PublishedAt, Is.EqualTo(Now.AddHours(1)));
            Assert.That(() => draft.Edit(Layout), Throws.TypeOf<DomainException>());
            Assert.That(() => draft.Publish(Now), Throws.TypeOf<DomainException>());
        });

        draft.Archive();

        Assert.Multiple(() =>
        {
            Assert.That(draft.State, Is.EqualTo(RoomVersionState.Archived));
            Assert.That(() => draft.Archive(), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void ADraftThatWasNeverPublished_CannotBeArchived() =>
        Assert.That(() => RoomVersion.Draft("shop", 1, Layout, null, Now).Archive(), Throws.TypeOf<DomainException>());

    [Test]
    public void GoingBack_IsANewDraftWithAnOldLayout()
    {
        var old = RoomVersion.Published("shop", Layout, Now);
        old.Archive();

        var back = old.DraftFrom(3, null, Now.AddDays(1), []);

        Assert.Multiple(() =>
        {
            Assert.That(back.Id, Is.Not.EqualTo(old.Id));
            Assert.That((back.RoomId, back.Number, back.State, back.Layout), Is.EqualTo(("shop", 3, RoomVersionState.Draft, Layout)));
            Assert.That(old.State, Is.EqualTo(RoomVersionState.Archived), "the old version stays as it was");
        });
    }

    [Test]
    public void ADraft_CountsItsEdits_SoASaveOverSomeoneElsesCanBeSpotted()
    {
        var draft = RoomVersion.Draft("shop", 2, Layout, null, Now);
        Assert.That(draft.Revision, Is.EqualTo(1));

        draft.Edit(Layout with { Name = "A" });
        draft.Edit(Layout with { Name = "B" });

        Assert.That(draft.Revision, Is.EqualTo(3));
    }

    [Test]
    public void AnAuditEntry_NeedsAnActionAndATarget()
    {
        var entry = RoomAuditEntry.Of(Guid.NewGuid(), "published", "shop", "version 2", Now);

        Assert.Multiple(() =>
        {
            Assert.That((entry.Action, entry.Target, entry.Detail, entry.At), Is.EqualTo(("published", "shop", "version 2", Now)));
            Assert.That(() => RoomAuditEntry.Of(Guid.NewGuid(), " ", "shop", "", Now), Throws.InstanceOf<ArgumentException>());
            Assert.That(() => RoomAuditEntry.Of(Guid.NewGuid(), "published", " ", "", Now), Throws.InstanceOf<ArgumentException>());
        });
    }

    [Test]
    public void ALook_TravelsWithTheDraft_IsKeptByALayoutOnlyEdit_AndCarriedToTheNextDraft()
    {
        var look = new RoomLook("#112233", "#445566", "#778899", new LookBackdrop([]));
        var other = look with { Sky = "#abcdef" };
        var draft = RoomVersion.Draft("shop", 2, Layout, null, Now, look);

        draft.Edit(Layout with { Name = "Edited" });
        var kept = draft.Look;
        draft.Edit(Layout, other);
        var replaced = draft.Look;
        draft.Publish(Now);
        var next = draft.DraftFrom(3, null, Now, []);

        Assert.Multiple(() =>
        {
            Assert.That(kept, Is.EqualTo(look), "an edit with no look leaves it");
            Assert.That(replaced, Is.EqualTo(other));
            Assert.That(next.Look, Is.EqualTo(other), "the next draft starts from the published look");
            Assert.That(RoomVersion.Draft("shop", 4, Layout, null, Now).Look, Is.Null);
        });
    }

    [Test]
    public void ADraftsLook_CanBeCleared_TakingASchedule_AndAVersionKeepsTheLookItWentLiveWith()
    {
        var admin = Guid.NewGuid();
        var look = new RoomLook("#112233", "#445566", "#778899", new LookBackdrop([]));
        var draft = RoomVersion.Draft("shop", 2, Layout, admin, Now, look);
        draft.Schedule(Now.AddDays(1), admin, Now);
        var revision = draft.Revision;

        draft.ClearLook();
        var bare = RoomVersion.Draft("shop", 3, Layout, admin, Now);
        bare.KeepLook(look);
        bare.KeepLook(look with { Sky = "#000000" });

        Assert.Multiple(() =>
        {
            Assert.That(draft.Look, Is.Null);
            Assert.That(draft.GoLiveAt, Is.Null);
            Assert.That(draft.Revision, Is.EqualTo(revision + 1));
            Assert.That(bare.Look, Is.EqualTo(look), "a look already kept is not replaced");
            Assert.That(() => RoomVersion.Published("shop", Layout, Now).ClearLook(), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void ADraft_ScheduledForLater_IsTakenOffByEditingItOrPublishingIt()
    {
        var admin = Guid.NewGuid();
        var draft = RoomVersion.Draft("shop", 2, Layout, admin, Now);

        draft.Schedule(Now.AddDays(1), admin, Now);
        Assert.That((draft.GoLiveAt, draft.ScheduledBy), Is.EqualTo((Now.AddDays(1), (Guid?)admin)));

        draft.Edit(Layout with { Name = "Changed" });
        Assert.That((draft.GoLiveAt, draft.ScheduledBy), Is.EqualTo(((DateTimeOffset?)null, (Guid?)null)), "an edit takes it off");

        draft.Schedule(Now.AddDays(1), admin, Now);
        draft.Publish(Now.AddDays(1));
        Assert.That(draft.GoLiveAt, Is.Null, "published, so nothing is waiting");
    }

    [Test]
    public void OnlyADraft_CanBeScheduled_AndOnlyForALaterTime()
    {
        var admin = Guid.NewGuid();
        var draft = RoomVersion.Draft("shop", 2, Layout, admin, Now);
        var published = RoomVersion.Published("shop", Layout, Now);

        Assert.Multiple(() =>
        {
            Assert.That(() => draft.Schedule(Now, admin, Now), Throws.TypeOf<DomainException>());
            Assert.That(() => draft.Schedule(Now.AddMinutes(-1), admin, Now), Throws.TypeOf<DomainException>());
            Assert.That(() => published.Schedule(Now.AddDays(1), admin, Now), Throws.TypeOf<DomainException>());
        });
    }

    [Test]
    public void AVersion_NeedsARoomAndANumberFromOne()
    {
        Assert.Multiple(() =>
        {
            Assert.That(() => RoomVersion.Draft(" ", 1, Layout, null, Now), Throws.InstanceOf<ArgumentException>());
            Assert.That(() => RoomVersion.Draft("shop", 0, Layout, null, Now), Throws.TypeOf<DomainException>());
        });
    }

    private static RoomOverlay Overlay(string id, string name) =>
        new(id, "shop", name, new OverlayWindow(new DateTimeOffset(2090, 1, 1, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2090, 2, 1, 0, 0, 0, TimeSpan.Zero)));

    [Test]
    public void GoingBack_BringsTheOverlaysThatWereLiveWithTheVersion_AndTakesAwayThoseThatWereNot()
    {
        var old = RoomVersion.Published("shop", Layout, Now);
        old.Archive();
        old.KeepOverlays([Overlay("winter", "Old winter")]);

        var back = old.DraftFrom(3, null, Now, [Overlay("winter", "New winter"), Overlay("party", "Party")]);
        var once = back.Overlays!.LaidOver([Overlay("winter", "New winter"), Overlay("party", "Party")]).ToList();

        Assert.Multiple(() =>
        {
            Assert.That(back.Overlays.Brings.Select(o => o.Name), Is.EqualTo(new[] { "Old winter" }));
            Assert.That(back.Overlays.Takes.Select(o => o.Id), Is.EqualTo(new[] { "party" }));
            Assert.That(once.Select(o => o.Name), Is.EqualTo(new[] { "Old winter" }), "published, the room has just those");
        });
    }

    [Test]
    public void GoingBackToAVersionThatWasLiveWithNone_TakesThemAll_AndToOneWhoseOverlaysAreNotKnown_TouchesNoneItDidNotBring()
    {
        var with = new[] { Overlay("winter", "Winter") };
        var none = RoomVersion.Published("shop", Layout, Now);
        none.KeepOverlays([]);
        var unknown = RoomVersion.Published("shop", Layout, Now);

        Assert.Multiple(() =>
        {
            Assert.That(none.DraftFrom(2, null, Now, with).Overlays!.Takes.Select(o => o.Id), Is.EqualTo(new[] { "winter" }));
            Assert.That(unknown.DraftFrom(2, null, Now, with).Overlays, Is.Null);
            Assert.That(() => RoomVersion.Draft("shop", 2, Layout, null, Now).KeepOverlays(with), Throws.TypeOf<DomainException>(), "a draft is not live");
        });
    }

    [Test]
    public void ADraft_TakesALiveOverlayAway_UntilItIsLeftAloneOrChangedInstead()
    {
        var draft = RoomVersion.Draft("shop", 2, Layout, null, Now);

        draft.TakeOverlay(Overlay("winter", "Winter"));
        var taken = draft.Overlays!.LaidOver([Overlay("winter", "Winter")]).ToList();
        draft.SetOverlay(Overlay("winter", "Changed"));
        var changed = draft.Overlays!;
        var left = draft.LeaveOverlay("winter");

        Assert.Multiple(() =>
        {
            Assert.That(taken, Is.Empty);
            Assert.That((changed.Brings.Count, changed.Takes.Count), Is.EqualTo((1, 0)), "a change in place of the removal");
            Assert.That(left, Is.True);
            Assert.That(draft.Overlays, Is.Null, "the live one stays as it is");
        });
    }
}
