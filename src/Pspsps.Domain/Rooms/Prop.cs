namespace Pspsps.Domain.Rooms;

/// <summary>
/// A piece of a room's decoration: what it is (<see cref="Kind"/>, one of <see cref="PropKinds"/>, which the browser
/// draws), where it stands (<see cref="Spot"/>), the circle round that spot it is drawn inside (<see cref="Radius"/>),
/// and which way it faces (<see cref="Facing"/>, in radians about the vertical: 0 faces the front of the room, where
/// the camera is). Decoration only, and cats walk through it, unless it has a <see cref="Block"/>: the radius round its
/// spot, in metres, that no cat may stand inside (a wall, a tree's trunk, a rock: <see cref="RoomFloor"/>).
/// </summary>
public sealed record Prop(string Kind, Position Spot, double Radius, double Facing = 0, double Block = 0)
{
    public static Prop BenchFacing(Position seat, Position view) =>
        new(PropKinds.Bench, seat, 1, Math.Atan2(seat.X - view.X, seat.Z - view.Z));
}

/// <summary>The kinds of prop the browser knows how to draw: the rooms' own, and the furniture in players' homes.</summary>
public static class PropKinds
{
    public const string MapBoard = "map-board";
    public const string Piano = "piano";
    public const string PottingBench = "potting-bench";
    public const string RodRack = "rod-rack";
    public const string PearTree = "pear-tree";
    public const string PackingCrate = "packing-crate";
    public const string Tree = "tree";
    public const string Bench = "bench";
    public const string Lamp = "lamp";
    public const string FlowerBed = "flower-bed";
    public const string CafeTable = "cafe-table";
    public const string Counter = "counter";
    public const string Plant = "plant";
    public const string CatTree = "cat-tree";
    public const string Rug = "rug";
    public const string Armchair = "armchair";
    public const string Sofa = "sofa";
    public const string FloorLamp = "floor-lamp";
    public const string Bookshelf = "bookshelf";
    public const string CatBed = "cat-bed";

    /// <summary>The shop's catalogue, open on a lectern: more than decoration, it is where things are bought.</summary>
    public const string CatalogueStand = "catalogue-stand";
    public const string HatShelf = "hat-shelf";
    public const string ShopCounter = "shop-counter";
    public const string Mirror = "mirror";
    public const string Goal = "goal";
    public const string HockeyNet = "hockey-net";
    public const string IcePatch = "ice-patch";
    public const string RinkBoard = "rink-board";

    /// <summary>The rounded rink's boards: high ones at the back, lower ones at the sides, low ones in front that hide no puck. Where they stand the puck keeps to their arcs (PitchBall.Of); cats walk through them all.</summary>
    public const string Rink2BoardBack = "rink2-board-back";
    public const string Rink2BoardSide = "rink2-board-side";
    public const string Rink2BoardFront = "rink2-board-front";

    /// <summary>The way in from the Fort's path: a post either side, and the sill the puck stops at.</summary>
    public const string Rink2GatePost = "rink2-gate-post";
    public const string Rink2Sill = "rink2-sill";
    public const string Rink2Net = "rink2-net";
    public const string YarnBall = "yarn-ball";
    public const string SnowCat = "snow-cat";
    public const string BookStack = "book-stack";
    public const string Globe = "globe";
    public const string YarnNook = "yarn-nook";
    public const string WindowSeat = "window-seat";
    public const string MarketStall = "market-stall";
    public const string PizzaTable = "pizza-table";
    public const string PizzaOven = "pizza-oven";
    public const string Stage = "stage";
    public const string SpeakerStack = "speaker-stack";
    public const string LightRig = "light-rig";
    public const string FishBarrel = "fish-barrel";
    public const string YarnBasket = "yarn-basket";
    public const string MarketCart = "market-cart";
    public const string Chalkboard = "chalkboard";
    public const string DoughTable = "dough-table";
    public const string WoodStack = "wood-stack";
    public const string FishTank = "fish-tank";
    public const string Jukebox = "jukebox";
    public const string DjBooth = "dj-booth";
    public const string BarStool = "bar-stool";
    public const string VelvetRope = "velvet-rope";
    public const string Podium = "podium";
    public const string Fountain = "fountain";
    public const string ShoreLighthouse = "shore-lighthouse";
    public const string ShoreDeckChair = "shore-deck-chair";
    public const string ShoreParasol = "shore-parasol";
    public const string ShoreRocks = "shore-rocks";
    public const string ShoreRowboat = "shore-rowboat";
    public const string ShoreSurfboards = "shore-surfboards";
    public const string ShorePicnicTable = "shore-picnic-table";
    public const string ShoreTubes = "shore-tubes";
    public const string ShoreBollard = "shore-bollard";
    public const string ShoreLifebuoy = "shore-lifebuoy";
    public const string ShoreLiftTower = "shore-lift-tower";
    public const string ShoreLiftHut = "shore-lift-hut";
    public const string ShorePost = "shore-post";
    public const string ShorePine = "shore-pine";
    public const string ShoreLodge = "shore-lodge";
    public const string ShoreTourStand = "shore-tour-stand";
    public const string ShoreSignpost = "shore-signpost";
    public const string FieldSandcastle = "field-sandcastle";
    public const string FieldSandcastleSmall = "field-sandcastle-small";
    public const string FieldBucket = "field-bucket";
    public const string FieldSapling = "field-sapling";
    public const string FieldPine = "field-pine";
    public const string FieldBush = "field-bush";
    public const string FieldRock = "field-rock";
    public const string FieldLog = "field-log";
    public const string FieldStump = "field-stump";
    public const string FieldSurfShack = "field-surf-shack";
    public const string FieldBonfire = "field-bonfire";
    public const string FieldTowel = "field-towel";
    public const string FieldUmbrella = "field-umbrella";
    public const string FieldSurfboards = "field-surfboards";
    public const string FieldLifeguardChair = "field-lifeguard-chair";
    public const string FieldCornerFlag = "field-corner-flag";
    public const string FieldBall = "field-ball";
    public const string PitchBall = "pitch-ball";
    public const string Puck = "puck";
    public const string FieldCone = "field-cone";
    public const string FieldSignpost = "field-signpost";
    public const string FieldBoulder = "field-boulder";
    public const string FieldTent = "field-tent";
    public const string FieldTentBlue = "field-tent-blue";
    public const string FieldFence = "field-fence";
    public const string FieldHedge = "field-hedge";
    public const string FieldFlowers = "field-flowers";
    public const string FieldMushrooms = "field-mushrooms";
    public const string FieldHayBale = "field-hay-bale";
    public const string FieldFlagPole = "field-flag-pole";
    public const string FieldPalisade = "field-palisade";
    public const string FieldStoneWall = "field-stone-wall";
    public const string FieldWaterfall = "field-waterfall";
    public const string FieldBigTree = "field-big-tree";
    public const string FieldFootbridge = "field-footbridge";
    public const string FieldArrowSign = "field-arrow-sign";
    public const string FieldBigRock = "field-big-rock";
    public const string FieldBrickDais = "field-brick-dais";
    public const string FieldVolleyballNet = "field-volleyball-net";
    public const string FieldGoldFish = "field-gold-fish";
    public const string FieldPicnic = "field-picnic";
    public const string Peaks2Outcrop = "peaks2-outcrop";
    public const string Peaks2Ledge = "peaks2-ledge";
    public const string Peaks2Boulder = "peaks2-boulder";
    public const string Peaks2Scree = "peaks2-scree";
    public const string Peaks2TrackFlag = "peaks2-track-flag";
    public const string Tunnel2RockMass = "tunnel2-rock-mass";
    public const string Tunnel2Boulder = "tunnel2-boulder";
    public const string Tunnel2IceSpur = "tunnel2-ice-spur";
    public const string BoilerTank = "boiler-tank";
    public const string BoilerPipes = "boiler-pipes";
    public const string BoilerCabinet = "boiler-cabinet";
    public const string BoilerCrates = "boiler-crates";
    public const string BoilerWorkbench = "boiler-workbench";
    public const string BoilerCatBasket = "boiler-cat-basket";
    public const string BoilerDrums = "boiler-drums";
    public const string BoilerCoalBin = "boiler-coal-bin";
    public const string BoilerFilingCabinets = "boiler-filing-cabinets";
    public const string BoilerRedTank = "boiler-red-tank";
    public const string BoilerCrateStack = "boiler-crate-stack";
    public const string BoilerPipeLadder = "boiler-pipe-ladder";
    public const string PoolLifeguardChair = "pool-lifeguard-chair";
    public const string PoolRingStand = "pool-ring-stand";
    public const string PoolKickboards = "pool-kickboards";
    public const string PoolLadder = "pool-ladder";
    public const string PoolStartBlock = "pool-start-block";
    public const string PoolTowelBench = "pool-towel-bench";
    public const string PoolFloat = "pool-float";
    public const string PoolRulesSign = "pool-rules-sign";

    /// <summary>The Dance Lounge's arcade cabinets: decoration for now, each its own kind so one can open a game of its own later.</summary>
    public const string ArcadeCabinetYarnDash = "arcade-cabinet-yarn-dash";

    /// <summary>The Dance Lounge's second arcade cabinet (see <see cref="ArcadeCabinetYarnDash"/>).</summary>
    public const string ArcadeCabinetKoiCatcher = "arcade-cabinet-koi-catcher";
    public const string LoungeFloorLamp = "lounge-floor-lamp";
    public const string LoungeBigPlant = "lounge-big-plant";
    public const string LoungeRoundTable = "lounge-round-table";
    public const string LoungeSnackBar = "lounge-snack-bar";
    public const string LoungeDrinksCart = "lounge-drinks-cart";
    public const string LoungeStageStep = "lounge-stage-step";
    public const string LoungeFloorCushions = "lounge-floor-cushions";
    public const string LoungeWingChair = "lounge-wing-chair";
    public const string LoungeClothTable = "lounge-cloth-table";
    public const string LoungeLampTable = "lounge-lamp-table";
    public const string LoungeDrinksTable = "lounge-drinks-table";
    public const string LoungeLeafyPlant = "lounge-leafy-plant";
    public const string LoungeStandingLamp = "lounge-standing-lamp";

    /// <summary>The Dance Lounge's big arcade cabinets, in place of <see cref="ArcadeCabinetYarnDash"/> and <see cref="ArcadeCabinetKoiCatcher"/>: decoration too, each its own kind so one can open a game of its own later.</summary>
    public const string LoungeYarnCabinet = "lounge-yarn-cabinet";
    public const string LoungeKoiCabinet = "lounge-koi-cabinet";

    /// <summary>The Night Club's speaker that swings open over the ladder down to the Boiler Room: a door's drawing (<see cref="DoorHatch"/>).</summary>
    public const string ClubSpeakerHatch = "club-speaker-hatch";

    /// <summary>The Plaza's manhole cover over the ladder down to the Underground Pool: a door's drawing.</summary>
    public const string PlazaManhole = "plaza-manhole";

    /// <summary>The ladder up from the Boiler Room to the Night Club: a door's drawing.</summary>
    public const string BoilerLadder = "boiler-ladder";

    /// <summary>The ladder up from the Underground Pool to the Plaza: a door's drawing.</summary>
    public const string PoolLadderUp = "pool-ladder-up";
    public const string Mall3Fountain = "mall3-fountain";
    public const string Mall3FoodCounter = "mall3-food-counter";
    public const string Mall3PastryCase = "mall3-pastry-case";
    public const string Mall3Carousel = "mall3-carousel";

    /// <summary>The Mall's escalator up to its upper level, drawn as the door at its foot in the hall.</summary>
    public const string MallEscalatorUp = "mall-escalator-up";

    /// <summary>The Mall's café tables for four, each laid for its own meal.</summary>
    public const string Mall4TableFish = "mall4-table-fish";
    public const string Mall4TableBurger = "mall4-table-burger";
    public const string Mall4TableSoup = "mall4-table-soup";

    /// <summary>The Mall's round rail of coats.</summary>
    public const string Mall4ClothesRack = "mall4-clothes-rack";

    /// <summary>The escalator up (<see cref="MallEscalatorUp"/>) at the size of the smaller hall.</summary>
    public const string Mall4EscalatorUp = "mall4-escalator-up";

    public const string MallTreeIsland = "mall-tree-island";
    public const string MallToyShelf = "mall-toy-shelf";
    public const string MallPetShelf = "mall-pet-shelf";
    public const string MallFlowerStand = "mall-flower-stand";
    public const string MallTreatCart = "mall-treat-cart";
    public const string MallDirectory = "mall-directory";
    public const string Plaza2Fence = "plaza2-fence";
    public const string Plaza2StoneBench = "plaza2-stone-bench";
    public const string Plaza2PetStatue = "plaza2-pet-statue";
    public const string Mine2HallPorch = "mine2-hall-porch";
    public const string Mine2ShackPorch = "mine2-shack-porch";
    public const string Mine2FishStatue = "mine2-fish-statue";
    public const string Mine2Lantern = "mine2-lantern";

    /// <summary>The Mine Shack's community garden: its bed of crops (drawn at its growth stage), the tank a throw fills to water it, and the shed its harvests go to (<see cref="Garden"/>).</summary>
    public const string GardenBed = "garden-bed";
    public const string GardenTank = "garden-tank";
    public const string GardenShed = "garden-shed";
    public const string Fort2Wall = "fort2-wall";
    public const string Fort2WallArch = "fort2-wall-arch";
    public const string Fort2Corner = "fort2-corner";
    public const string Fort2Turret = "fort2-turret";
    public const string Fort2KeepRed = "fort2-keep-red";
    public const string Fort2KeepBlue = "fort2-keep-blue";
    public const string Mall2Escalator = "mall2-escalator";
    public const string Mall2Fountain = "mall2-fountain";
    public const string Mall2Column = "mall2-column";
    public const string Mall2Tree = "mall2-tree";
    public const string Mall2FoodCounter = "mall2-food-counter";
    public const string Mall2PastryCase = "mall2-pastry-case";
    public const string Town2Planter = "town2-planter";
    public const string Town2CafeChair = "town2-cafe-chair";
    public const string Town2Table = "town2-table";
    public const string Town2ClothesRack = "town2-clothes-rack";
    public const string Town2Mailbox = "town2-mailbox";
    public const string Town2WestSign = "town2-west-sign";
    public const string Pitch2CornerFlag = "pitch2-corner-flag";
    public const string Village2RunTube = "village2-run-tube";
    public const string Village2TubePile = "village2-tube-pile";
    public const string Village2LiftBase = "village2-lift-base";
    public const string Village2TourBooth = "village2-tour-booth";
    public const string Village2Rail = "village2-rail";
    public const string Village2PorchSteps = "village2-porch-steps";
    public const string Village2LogPile = "village2-log-pile";
    public const string Village2Bench = "village2-bench";
    public const string Village2FlowerTub = "village2-flower-tub";
    public const string Village2Boulder = "village2-boulder";
    public const string Beach2Lighthouse = "beach2-lighthouse";
    public const string Beach2DeckChair = "beach2-deck-chair";
    public const string Beach2Umbrella = "beach2-umbrella";
    public const string Beach2CrateStack = "beach2-crate-stack";
    public const string Beach2Crate = "beach2-crate";
    public const string Beach2Buoy = "beach2-buoy";
    public const string Beach2NetPile = "beach2-net-pile";
    public const string Beach2Anchor = "beach2-anchor";
    public const string LighthouseStage = "lighthouse-stage";
    public const string LighthouseChairs = "lighthouse-chairs";
    public const string LighthouseShipsWheel = "lighthouse-ships-wheel";
    public const string LighthouseBottleCrate = "lighthouse-bottle-crate";
    public const string LighthouseSaleCrate = "lighthouse-sale-crate";
    public const string HarbourBuoyGreen = "harbour-buoy-green";
    public const string HarbourBuoyRed = "harbour-buoy-red";
    public const string LighthouseChartTable = "lighthouse-chart-table";
    public const string LighthouseRopeCoil = "lighthouse-rope-coil";
    public const string LighthouseCoatStand = "lighthouse-coat-stand";
    public const string LighthouseSpiralStairs = "lighthouse-spiral-stairs";
    public const string LighthouseStageAmp = "lighthouse-stage-amp";
    public const string LighthouseGrandStairs = "lighthouse-grand-stairs";
    public const string LighthouseDrumKit = "lighthouse-drum-kit";
    public const string LighthouseMicrophone = "lighthouse-microphone";
    public const string LighthouseSpeakerTower = "lighthouse-speaker-tower";
    public const string LighthouseGrandPiano = "lighthouse-grand-piano";
    public const string LighthouseFoldingChair = "lighthouse-folding-chair";
    public const string BeaconLanternRoom = "beacon-lantern-room";
    public const string BeaconTelescope = "beacon-telescope";
    public const string BeaconControlPanel = "beacon-control-panel";
    public const string BeaconDeckHatch = "beacon-deck-hatch";
    public const string BeaconSwitchPlate = "beacon-switch-plate";
    public const string BeaconFogHorn = "beacon-fog-horn";
    public const string BeaconBulbCrate = "beacon-bulb-crate";
    public const string BeaconOilCans = "beacon-oil-cans";
    public const string BeaconAnemometer = "beacon-anemometer";
    public const string BeaconStairwell = "beacon-stairwell";
    public const string BeaconJetpack = "beacon-jetpack";
    public const string BeaconGreatLamp = "beacon-great-lamp";
    public const string BeaconSpyglass = "beacon-spyglass";
    public const string BeaconDeckStairs = "beacon-deck-stairs";
    public const string LodgeSofaPurple = "lodge-sofa-purple";
    public const string LodgeSofaOrange = "lodge-sofa-orange";
    public const string LodgeWingChair = "lodge-wing-chair";
    public const string LodgeFishingGear = "lodge-fishing-gear";
    public const string LodgeIceChest = "lodge-ice-chest";
    public const string LodgeStairs = "lodge-stairs";
    public const string LoftStairwell = "loft-stairwell";
    public const string LoftSofaRed = "loft-sofa-red";
    public const string LoftSofaBlue = "loft-sofa-blue";
    public const string LoftRockingHorse = "loft-rocking-horse";
    public const string LoftTrunks = "loft-trunks";
    public const string LoftBoxes = "loft-boxes";
    public const string LoftClothTable = "loft-cloth-table";
    public const string LodgeFireplace = "lodge-fireplace";
    public const string LoftChimney = "loft-chimney";
    /// <summary>The Peakside Phones' phone booth at the back: the secret way down to the Agents' Command Room (a hatch: its glass door swings open).</summary>
    public const string PhonesBooth = "phones-booth";
    /// <summary>The Peakside Phones' round reception desk under its big window.</summary>
    public const string PhonesReception = "phones-reception";
    /// <summary>The Peakside Phones' rows of office desks, with their screens, phones and chairs.</summary>
    public const string PhonesDeskBlock = "phones-desk-block";
    public const string PhonesCoffeeMachine = "phones-coffee-machine";
    public const string PhonesWaterCooler = "phones-water-cooler";
    public const string PhonesArmchair = "phones-armchair";
    public const string PhonesSideDesk = "phones-side-desk";
    public const string PhonesPotPlant = "phones-pot-plant";
    public const string PhonesSofa = "phones-sofa";
    public const string PhonesWaitingChairs = "phones-waiting-chairs";
    /// <summary>The Agents' Command Room's briefing table on its raised platform: a table of Paw Four (RoomDefinition.GameTables).</summary>
    public const string AgentsBriefingTable = "agents-briefing-table";
    public const string AgentsGreatLift = "agents-great-lift";
    public const string AgentsGridTable = "agents-grid-table";
    /// <summary>The Agents' Command Room's tube back up to the Peakside Phones (a hatch: its glass door swings open).</summary>
    public const string AgentsTube = "agents-tube";
    public const string AgentsCell = "agents-cell";
    public const string AgentsOldDesk = "agents-old-desk";
    public const string AgentsLabBench = "agents-lab-bench";
    public const string AgentsMissionTerminal = "agents-mission-terminal";
    public const string AgentsConsole = "agents-console";
    public const string AgentsShelf = "agents-shelf";
    /// <summary>The landing inside the Peakside Phones' doors, its green steps down into the room: the door's mat lies at their foot.</summary>
    public const string PhonesLanding = "phones-landing";
    public const string PhonesCoffeeTable = "phones-coffee-table";
    public const string AgentsSpeakerTower = "agents-speaker-tower";
    public const string AgentsFilesDesk = "agents-files-desk";
    public const string AgentsGearRack = "agents-gear-rack";
    /// <summary>The Wildpaw Glade's feast table: a great sawn stump with a giant spoon, knife and fork, its great seat behind it and four stump seats round it, each turned to face it with a little frog on it.</summary>
    public const string GladeFeastTable = "glade-feast-table";
    /// <summary>A wild pet's burrow in the Wildpaw Glade: a mound of earth under a straw thatch with a glowing round doorway.</summary>
    public const string GladeBurrow = "glade-burrow";
    /// <summary>The Wildpaw Glade's great cliff ledge on the left: mauve rock, a shelf jutting out over a cave's dark mouth.</summary>
    public const string GladeCliffLedge = "glade-cliff-ledge";
    /// <summary>The Wildpaw Glade's rock steps at its back left: a shelf of mauve rock in two tiers with a wild pet's burrow sat on it, rough steps up to it.</summary>
    public const string GladeRockSteps = "glade-rock-steps";
    /// <summary>The low bank of rock along the right of the Wildpaw Glade's upper lawn.</summary>
    public const string GladeRockBank = "glade-rock-bank";
    public const string Cafe2Sofa = "cafe2-sofa";
    public const string Cafe2Armchair = "cafe2-armchair";
    public const string Cafe2CoffeeTable = "cafe2-coffee-table";
    public const string Cafe2ServiceBar = "cafe2-service-bar";
    public const string Cafe2JuiceBar = "cafe2-juice-bar";
    public const string Cafe2Stools = "cafe2-stools";
    public const string Cafe2FruitTable = "cafe2-fruit-table";
    public const string Cafe2PottedTree = "cafe2-potted-tree";
    public const string Cafe2SackTrolley = "cafe2-sack-trolley";
    public const string Dock2Speedboat = "dock2-speedboat";
    public const string Dock2Pile = "dock2-pile";
    public const string Dock2LanternRock = "dock2-lantern-rock";
    public const string Dock2TubeStack = "dock2-tube-stack";
    public const string Dock2SurfSign = "dock2-surf-sign";
    public const string Dock2PicnicTable = "dock2-picnic-table";
    public const string Dock2Bench = "dock2-bench";
    public const string Dock2Pine = "dock2-pine";
    public const string Dock2ArrowSign = "dock2-arrow-sign";
    public const string Dock2Boulder = "dock2-boulder";
    public const string Dock2Fountain = "dock2-fountain";
    public const string Dock2LifeRing = "dock2-life-ring";
    public const string Books2Press = "books2-press";
    public const string Books2EditorDesk = "books2-editor-desk";
    public const string Books2ReceptionDesk = "books2-reception-desk";
    public const string Books2Bookcase = "books2-bookcase";
    public const string Books2ComputerDesk = "books2-computer-desk";
    public const string Books2Sofa = "books2-sofa";
    public const string Books2NoticeBoard = "books2-notice-board";
    public const string Books2FilingCabinet = "books2-filing-cabinet";
    public const string Books2GameTable = "books2-game-table";
    public const string Books2Stool = "books2-stool";
    public const string Books2Post = "books2-post";
    public const string Books2CoatRack = "books2-coat-rack";
    public const string Books2SideTable = "books2-side-table";
    public const string Forest2FallCrag = "forest2-fall-crag";
    public const string Forest2CaveCrag = "forest2-cave-crag";
    public const string Forest2MossyLog = "forest2-mossy-log";
    public const string Forest2Stump = "forest2-stump";
    public const string Forest2Boulder = "forest2-boulder";
    public const string Forest2Fern = "forest2-fern";
    public const string Forest2WestSign = "forest2-west-sign";
    public const string R9ForestCaveMass = "r9forest-cave-mass";
    public const string R9ForestRockLedge = "r9forest-rock-ledge";
    public const string CourtyardCatStatue = "courtyard-cat-statue";
    public const string CourtyardRockGarden = "courtyard-rock-garden";
    public const string CourtyardPine = "courtyard-pine";
    public const string CourtyardStoneLantern = "courtyard-stone-lantern";
    public const string PizzaBooth = "pizza-booth";
    public const string PizzaKitchenRange = "pizza-kitchen-range";
    public const string PizzaConveyor = "pizza-conveyor";
    public const string PizzaCounter = "pizza-counter";
    public const string PizzaStage = "pizza-stage";
    public const string PizzaTankOven = "pizza-tank-oven";
    public const string PizzaHostStand = "pizza-host-stand";
    public const string PizzaGreenTable = "pizza-green-table";
    public const string PizzaSaladBar = "pizza-salad-bar";
    public const string PetShopAdoptStand = "petshop-adopt-stand";
    public const string PetShopTreatTower = "petshop-treat-tower";
    public const string PetShopGrotto = "petshop-grotto";
    public const string PetShopFoodMachine = "petshop-food-machine";
    public const string PetShopWagon = "petshop-wagon";
    public const string PetShopStoneArch = "petshop-stone-arch";
    public const string PetShopBigBed = "petshop-big-bed";
    public const string PetShopBlueBed = "petshop-blue-bed";
    public const string PetShopPetHouse = "petshop-pet-house";
    public const string PetShopEasel = "petshop-easel";
    public const string PetShopToyBall = "petshop-toy-ball";
    public const string PetShopBowls = "petshop-bowls";
    public const string PetShopSurfboard = "petshop-surfboard";
    public const string PetShopTray = "petshop-tray";
    /// <summary>The Pet Park's hollow tree, its centrepiece: a great stump with a hole to sleep in, a tyre swing, and the broad boardwalk that bridges to it from the zip tower's rocks.</summary>
    public const string PetParkTreeHouse = "petpark-tree-house";
    /// <summary>The Pet Park's zip line: the tower on its rocks, and the post its cable runs down to.</summary>
    public const string PetParkZipTower = "petpark-zip-tower";
    public const string PetParkZipPost = "petpark-zip-post";
    /// <summary>The Pet Park's feeding trough of berries, between the Pet Shop's side door and the gate.</summary>
    public const string PetParkTrough = "petpark-trough";
    public const string PetParkHydrant = "petpark-hydrant";
    public const string PetParkSlide = "petpark-slide";
    public const string PetParkNoticeBoard = "petpark-notice-board";
    /// <summary>The Pet Park's big beach ball, red and cream, on the paths at the front.</summary>
    public const string PetParkBeachBall = "petpark-beach-ball";
    /// <summary>The Pet Park's herding pen: a little fenced field with its gate and sign, where a cat herds frogs into the pen (the herding game).</summary>
    public const string PetParkHerdingPen = "petpark-herding-pen";
    /// <summary>Furniture for frogs (<see cref="Shop.ShopItem.ForPets"/>), for a home: beds and houses, toys to climb and run in, dishes, a washer and a grooming chair.</summary>
    public const string FrogBed = "frog-bed";
    public const string FrogHouse = "frog-house";
    public const string FrogDome = "frog-dome";
    public const string FrogTent = "frog-tent";
    public const string FrogPost = "frog-post";
    public const string FrogTallPost = "frog-tall-post";
    public const string FrogClimbingTower = "frog-climbing-tower";
    public const string FrogWheel = "frog-wheel";
    public const string FrogBall = "frog-ball";
    public const string FrogTree = "frog-tree";
    public const string FrogCondo = "frog-condo";
    public const string FrogWaterDish = "frog-water-dish";
    public const string FrogWaterBottle = "frog-water-bottle";
    public const string FrogDoubleDish = "frog-double-dish";
    public const string FrogWasher = "frog-washer";
    public const string FrogGroomingChair = "frog-grooming-chair";
    public const string CoveHutSteps = "cove-hut-steps";
    public const string CoveSurfboardRack = "cove-surfboard-rack";
    public const string CoveTikiTable = "cove-tiki-table";
    public const string CoveChest = "cove-chest";
    public const string CoveLampPost = "cove-lamp-post";
    public const string CoveStarRock = "cove-star-rock";
    public const string CoveBinoculars = "cove-binoculars";
    public const string CoveSurfSpot = "cove-surf-spot";
    public const string TunnelCart = "tunnel-cart";
    public const string TunnelBuffer = "tunnel-buffer";
    public const string TunnelNoticeBoard = "tunnel-notice-board";
    public const string TunnelDesk = "tunnel-desk";
    public const string TunnelStool = "tunnel-stool";
    public const string TunnelGearRack = "tunnel-gear-rack";
    public const string TunnelLanternPost = "tunnel-lantern-post";
    public const string TunnelRockPile = "tunnel-rock-pile";
    public const string TunnelOreCrate = "tunnel-ore-crate";
    public const string TunnelCrystalCluster = "tunnel-crystal-cluster";
    public const string PeaksLiftStation = "peaks-lift-station";
    public const string PeaksHut = "peaks-hut";
    public const string PeaksRunGate = "peaks-run-gate";
    public const string PeaksTrailSign = "peaks-trail-sign";
    public const string PeaksTubes = "peaks-tubes";
    public const string PeaksCrag = "peaks-crag";

    /// <summary>The start of run 1 of the Alpine Slide at Scratching Peaks: a gate and its sleds, two (RoomDefinition.SlideRuns).</summary>
    public const string PeaksSlideStart1 = "peaks-slide-start-1";

    /// <summary>The start of run 2 of the Alpine Slide: two sleds.</summary>
    public const string PeaksSlideStart2 = "peaks-slide-start-2";

    /// <summary>The start of run 3 of the Alpine Slide: three sleds.</summary>
    public const string PeaksSlideStart3 = "peaks-slide-start-3";

    /// <summary>The start of run 4 of the Alpine Slide: four sleds.</summary>
    public const string PeaksSlideStart4 = "peaks-slide-start-4";

    /// <summary>The start of run 1 of the Alpine Slide on the summit: its sleds, two, in a slot between two low bars, and a board (RoomDefinition.SlideRuns).</summary>
    public const string Peaks3Start1 = "peaks3-start-1";

    /// <summary>The start of run 2 on the summit: two sleds.</summary>
    public const string Peaks3Start2 = "peaks3-start-2";

    /// <summary>The start of run 3 on the summit: three sleds.</summary>
    public const string Peaks3Start3 = "peaks3-start-3";

    /// <summary>The start of run 4 on the summit: four sleds.</summary>
    public const string Peaks3Start4 = "peaks3-start-4";
    public const string Peaks3TubePile = "peaks3-tube-pile";
    public const string Peaks3Tube = "peaks3-tube";
    public const string Peaks3PlankBench = "peaks3-plank-bench";
    public const string Peaks3PawPost = "peaks3-paw-post";
    public const string Peaks3LiftWheel = "peaks3-lift-wheel";

    /// <summary>A chairlift's chair waiting at a station: a door's drawing (<see cref="DoorHatch"/>), to the other station.</summary>
    public const string ChairliftChair = "chairlift-chair";
    public const string Peaks3Rail = "peaks3-rail";
    public const string Peaks3Tuft = "peaks3-tuft";
    public const string FortWall = "fort-wall";
    public const string FortWallArch = "fort-wall-arch";
    public const string FortTowerRed = "fort-tower-red";
    public const string FortTowerBlue = "fort-tower-blue";
    public const string FortTurret = "fort-turret";
    public const string FortBalloonPile = "fort-balloon-pile";
    public const string FortSandCat = "fort-sand-cat";
    public const string FortBalloonTarget = "fort-balloon-target";
    public const string DojoNewGate = "dojo-new-gate";
    public const string DojoNewIncense = "dojo-new-incense";
    public const string DojoNewBonsai = "dojo-new-bonsai";
    public const string DojoNewStatue = "dojo-new-statue";
    public const string DojoNewLantern = "dojo-new-lantern";
    public const string DojoNewDummy = "dojo-new-dummy";
    public const string DojoFireClosed = "dojo-fire-closed";
    public const string DojoWaterClosed = "dojo-water-closed";
    public const string CourtyardSnowBridge = "courtyard-snow-bridge";
    public const string SnowFortsTable = "snow-forts-table";
    public const string SnowFortWall = "snow-fort-wall";
    public const string SnowBannerFire = "snow-banner-fire";
    public const string SnowBannerWater = "snow-banner-water";
    public const string SnowBannerSnow = "snow-banner-snow";

    /// <summary>
    /// The Pavilion's third banner from before the duel's third element was snow: the live room places it until that room
    /// is published again with <see cref="SnowBannerSnow"/>, and every publish checks the whole live book, so it stays
    /// drawable until then.
    /// </summary>
    public const string SnowBannerLeaf = "snow-banner-leaf";
    public const string SnowRefereeStage = "snow-referee-stage";
    public const string SnowBallStack = "snow-ball-stack";
    public const string SnowSled = "snow-sled";
    public const string SnowPine = "snow-pine";
    public const string SnowSwordRack = "snow-sword-rack";
    public const string SnowIceCat = "snow-ice-cat";
    public const string SnowIceCrystals = "snow-ice-crystals";
    public const string SnowLantern = "snow-lantern";
    public const string FireStonesTable2 = "fire-stones-table-2";
    public const string FireStonesTable3 = "fire-stones-table-3";
    public const string FireStonesTable4 = "fire-stones-table-4";

    /// <summary>The tables of Fire Stones with the outer ring as the game has it (card duels and all-elements stones); the tables above stay drawable for the live room.</summary>
    public const string FireStonesBoard2 = "fire-stones-board-2";
    public const string FireStonesBoard3 = "fire-stones-board-3";
    public const string FireStonesBoard4 = "fire-stones-board-4";
    public const string FireBrazier = "fire-brazier";
    public const string FireLavaRocks = "fire-lava-rocks";
    public const string FireBanner = "fire-banner";
    public const string FireGong = "fire-gong";
    public const string FireSenseiDais = "fire-sensei-dais";
    public const string FireKettle = "fire-kettle";
    public const string FireCatStatue = "fire-cat-statue";
    public const string FireScoreBoard = "fire-score-board";
    public const string FireLantern = "fire-lantern";
    public const string FireWoodPile = "fire-wood-pile";
    public const string CascadeTable2 = "cascade-table-2";
    public const string CascadeTable3 = "cascade-table-3";
    public const string CascadeTable4 = "cascade-table-4";
    public const string WaterSenseiDais = "water-sensei-dais";
    public const string WaterGong = "water-gong";
    public const string WaterLantern = "water-lantern";
    public const string WaterReeds = "water-reeds";
    public const string WaterFountain = "water-fountain";
    public const string WaterRocks = "water-rocks";
    public const string WaterBanner = "water-banner";
    public const string WaterCatStatue = "water-cat-statue";
    public const string WaterScoreBoard = "water-score-board";
    public const string WaterUmbrella = "water-umbrella";
    public const string DojoWaterBasin = "dojo-water-basin";
    public const string WaterCaveDais = "water-cave-dais";
    public const string WaterDiverStatue = "water-diver-statue";
    public const string WaterNinjaStatue = "water-ninja-statue";
    public const string WaterCaveLantern = "water-cave-lantern";
    public const string WaterLegendTablet = "water-legend-tablet";
    public const string WaterRulesTablet = "water-rules-tablet";
    public const string WaterCrystals = "water-crystals";
    public const string SummitTable = "summit-table";
    public const string SnowNinjaStatueOpen = "snow-ninja-statue-open";
    public const string SnowNinjaStatueCrossed = "snow-ninja-statue-crossed";

    /// <summary>The snow dojo's great ice cats: one caught in the air after a snowball, one sitting tall in a long scarf, its tail round its feet.</summary>
    public const string SnowPouncingCat = "snow-pouncing-cat";
    public const string SnowScarfCat = "snow-scarf-cat";

    /// <summary>The water dojo's bronze cats: one with a fish in its landing net, one riding a great koi.</summary>
    public const string WaterNetCat = "water-net-cat";
    public const string WaterKoiCat = "water-koi-cat";

    /// <summary>The icy rock cave mouth at the Frost Pavilion's left: the way into Tusk's cave, open only to cats holding the snow gem.</summary>
    public const string SnowCaveMouth = "snow-cave-mouth";

    /// <summary>The ice dais in Tusk's cave where the fight against him starts (<see cref="RoomDefinition.TuskTables"/>).</summary>
    public const string TuskTable = "tusk-table";

    /// <summary>A tall pillar of ice in Tusk's cave, floor to roof.</summary>
    public const string TuskIcePillar = "tusk-ice-pillar";

    /// <summary>Two great tusks of ice crossed over the way to Tusk's lair.</summary>
    public const string TuskArch = "tusk-arch";
    public const string MallEscalator = "mall-escalator";
    public const string MallFountain = "mall-fountain";
    public const string MallColumn = "mall-column";
    public const string MallTree = "mall-tree";
    public const string MallPastryCase = "mall-pastry-case";
    public const string MallClothesRack = "mall-clothes-rack";
    public const string MallPlanter = "mall-planter";
    public const string MallFoodCounter = "mall-food-counter";
    public const string MallCafeTable = "mall-cafe-table";
    public const string MallKiosk = "mall-kiosk";
    public const string MallJuiceKiosk = "mall-juice-kiosk";
    public const string HotelFountain = "hotel-fountain";
    public const string HotelDesk = "hotel-desk";
    public const string HotelChair = "hotel-chair";
    public const string HotelColumn = "hotel-column";
    public const string HotelCypress = "hotel-cypress";
    public const string HotelLuggageCart = "hotel-luggage-cart";
    public const string HotelRail = "hotel-rail";
    public const string HotelJuiceBar = "hotel-juice-bar";
    public const string HotelPetBed = "hotel-pet-bed";
    public const string HotelSideTable = "hotel-side-table";
    public const string HotelSofa = "hotel-sofa";
    public const string HotelSnackTable = "hotel-snack-table";
    public const string HotelFloorSign = "hotel-floor-sign";
    public const string HotelElevatorUp = "hotel-elevator-up";
    public const string HotelElevatorDown = "hotel-elevator-down";
    public const string HotelLiftToLobby = "hotel-lift-to-lobby";
    public const string HotelLiftToSpa = "hotel-lift-to-spa";
    public const string HotelLiftToRoof = "hotel-lift-to-roof";
    public const string HotelStepBoard = "hotel-step-board";
    public const string HotelTreadmill = "hotel-treadmill";
    public const string HotelWeights = "hotel-weights";
    public const string HotelPunchingBag = "hotel-punching-bag";
    public const string HotelGymSound = "hotel-gym-sound";
    public const string HotelSpaBench = "hotel-spa-bench";
    public const string HotelSpaDivider = "hotel-spa-divider";
    public const string HotelGroomingChair = "hotel-grooming-chair";
    public const string HotelGroomingRecliner = "hotel-grooming-recliner";
    public const string HotelVanity = "hotel-vanity";
    public const string HotelProductShelf = "hotel-product-shelf";
    public const string HotelShowerCorner = "hotel-shower-corner";
    public const string HotelGroomingStool = "hotel-grooming-stool";
    public const string HotelTowelBasket = "hotel-towel-basket";
    public const string HotelRoofPool = "hotel-roof-pool";
    public const string HotelRoofBooth = "hotel-roof-booth";
    public const string HotelRoofBench = "hotel-roof-bench";
    public const string HotelRoofDaybed = "hotel-roof-daybed";
    public const string HotelRoofDjTable = "hotel-roof-dj-table";
    public const string HotelRoofTill = "hotel-roof-till";
    public const string HotelRoofTowels = "hotel-roof-towels";
    public const string HotelRoofLounger = "hotel-roof-lounger";
    public const string HotelRoofSideTable = "hotel-roof-side-table";
    public const string HotelRoofPlanter = "hotel-roof-planter";
    public const string ClubDjStage = "club-dj-stage";
    public const string ClubSpeaker = "club-speaker";
    public const string ClubLightColumn = "club-light-column";
    public const string ClubSofa = "club-sofa";
    public const string ClubArmchair = "club-armchair";
    public const string ClubTable = "club-table";
    public const string ClubSignup = "club-signup";
    public const string ClubGlowPlant = "club-glow-plant";
    public const string BoutiquePalm = "boutique-palm";
    public const string BoutiqueClothesRail = "boutique-clothes-rail";
    public const string BoutiqueSalonChair = "boutique-salon-chair";
    public const string BoutiqueVanity = "boutique-vanity";
    public const string BoutiqueChest = "boutique-chest";
    public const string BoutiquePouf = "boutique-pouf";
    public const string BoutiqueOttoman = "boutique-ottoman";
    public const string BoutiqueGlassesStand = "boutique-glasses-stand";
    public const string BoutiqueDeskChair = "boutique-desk-chair";
    public const string BoutiqueMannequin = "boutique-mannequin";
    public const string BoutiqueMannequinBlue = "boutique-mannequin-blue";
    public const string BoutiqueMannequinYellow = "boutique-mannequin-yellow";
    public const string LaneTree = "lane-tree";
    public const string LaneTreeDark = "lane-tree-dark";
    public const string LaneBlossom = "lane-blossom";
    public const string LaneArchPost = "lane-arch-post";
    public const string DoorwayOutBoiler = "doorway-out-boiler";
    public const string DoorwayOutCafe = "doorway-out-cafe";
    public const string DoorwayOutClothes = "doorway-out-clothes";
    public const string DoorwayOutClub = "doorway-out-club";
    public const string DoorwayOutPizza = "doorway-out-pizza";
    public const string DoorwayOutPetshop = "doorway-out-petshop";
    public const string DoorwayOutHotel = "doorway-out-hotel";
    public const string DoorwayOutMall = "doorway-out-mall";
    public const string DoorwayOutLighthouse = "doorway-out-lighthouse";
    public const string DoorwayOutBooks = "doorway-out-books";
    public const string DoorwayCafe = "doorway-cafe";
    public const string DoorwayClothes = "doorway-clothes";
    public const string DoorwayClub = "doorway-club";
    public const string DoorwayPetshop = "doorway-petshop";
    public const string DoorwayHotel = "doorway-hotel";
    public const string DoorwayMall = "doorway-mall";
    public const string DoorwayPizza = "doorway-pizza";
    public const string DoorwayDojo = "doorway-dojo";
    public const string DoorwaySlidingFire = "doorway-sliding-fire";
    public const string DoorwaySlidingCold = "doorway-sliding-cold";
    public const string DoorwaySlidingWater = "doorway-sliding-water";
    public const string DoorwayToPark = "doorway-to-park";
    public const string DoorwayArch = "doorway-arch";
    public const string DoorwayToPetshop = "doorway-to-petshop";
    public const string DoorwayParkShop = "doorway-park-shop";
    public const string DoorwayBoilerPool = "doorway-boiler-pool";
    public const string DoorwayLighthouse = "doorway-lighthouse";
    public const string DoorwayLodge = "doorway-lodge";
    public const string DoorwayPhones = "doorway-phones";
    public const string DoorwayLodgeOut = "doorway-lodge-out";
    public const string DoorwaySlidingPhones = "doorway-sliding-phones";
    public const string DoorwayToPool = "doorway-to-pool";
    public const string DoorwayToTunnels = "doorway-to-tunnels";
    public const string DoorwayToPavilion = "doorway-to-pavilion";
    public const string BoilerWallLadder = "boiler-wall-ladder";
    public const string LighthouseIronStairs = "lighthouse-iron-stairs";
    public const string BeaconIronStairs = "beacon-iron-stairs";

    public static IReadOnlyList<string> All { get; } =
    [
        Tree, Bench, Lamp, FlowerBed, CafeTable, Counter, Plant, CatTree, Rug, Armchair, Sofa, FloorLamp, Bookshelf, CatBed,
        MapBoard, Piano, PottingBench, RodRack, PearTree, PackingCrate,
        Goal, HockeyNet, PitchBall, Puck, IcePatch, RinkBoard, Rink2BoardBack, Rink2BoardSide, Rink2BoardFront, Rink2GatePost, Rink2Sill, Rink2Net, YarnBall, SnowCat,
        CatalogueStand, HatShelf, ShopCounter, Mirror, BookStack, Globe, YarnNook, WindowSeat,
        MarketStall, PizzaTable, PizzaOven, Stage, SpeakerStack, LightRig, FishBarrel, YarnBasket, MarketCart, Chalkboard,
        DoughTable, WoodStack, FishTank, Jukebox, DjBooth, BarStool, VelvetRope, Podium, Fountain,
        ShoreLighthouse, ShoreDeckChair, ShoreParasol, ShoreRocks, ShoreRowboat, ShoreSurfboards, ShorePicnicTable, ShoreTubes, ShoreBollard, ShoreLifebuoy, ShoreLiftTower, ShoreLiftHut, ShorePost, ShorePine, ShoreLodge, ShoreTourStand, ShoreSignpost,
        FieldSandcastle, FieldSandcastleSmall, FieldBucket, FieldSapling, FieldPine, FieldBush, FieldRock, FieldLog, FieldStump,
        FieldSurfShack, FieldBonfire, FieldTowel, FieldUmbrella, FieldSurfboards, FieldLifeguardChair, FieldCornerFlag, FieldBall,
        FieldCone, FieldSignpost,
        FieldBoulder, FieldTent, FieldTentBlue, FieldFence, FieldHedge, FieldFlowers, FieldMushrooms, FieldHayBale, FieldFlagPole, FieldPalisade, FieldStoneWall,
        FieldWaterfall, FieldBigTree, FieldFootbridge, FieldArrowSign, FieldBigRock, FieldBrickDais, FieldVolleyballNet, FieldGoldFish, FieldPicnic,
        Peaks2Outcrop, Peaks2Ledge, Peaks2Boulder, Peaks2Scree, Peaks2TrackFlag,
        Mall3Fountain, Mall3FoodCounter, Mall3PastryCase, Mall3Carousel,
        MallEscalatorUp, MallTreeIsland, MallToyShelf, MallPetShelf, MallFlowerStand, MallTreatCart, MallDirectory,
        Mall4TableFish, Mall4TableBurger, Mall4TableSoup, Mall4ClothesRack, Mall4EscalatorUp,
        Plaza2Fence, Plaza2StoneBench, Plaza2PetStatue,
        Mine2HallPorch, Mine2ShackPorch, Mine2FishStatue, Mine2Lantern, GardenBed, GardenTank, GardenShed,
        Mall2Escalator, Mall2Fountain, Mall2Column, Mall2Tree, Mall2FoodCounter, Mall2PastryCase,
        Town2Planter, Town2CafeChair, Town2Table, Town2ClothesRack, Town2Mailbox, Town2WestSign,

        Pitch2CornerFlag,
        Village2RunTube, Village2TubePile, Village2LiftBase, Village2TourBooth, Village2Rail, Village2PorchSteps, Village2LogPile, Village2Bench, Village2FlowerTub, Village2Boulder,
        Beach2Lighthouse, Beach2DeckChair, Beach2Umbrella, Beach2CrateStack, Beach2Crate, Beach2Buoy, Beach2NetPile, Beach2Anchor,
        LighthouseStage, LighthouseChairs, LighthouseShipsWheel, LighthouseBottleCrate, LighthouseSaleCrate, HarbourBuoyGreen, HarbourBuoyRed, LighthouseChartTable, LighthouseRopeCoil, LighthouseCoatStand, LighthouseSpiralStairs,
        LighthouseStageAmp,
        LighthouseGrandStairs, LighthouseDrumKit, LighthouseMicrophone, LighthouseSpeakerTower, LighthouseGrandPiano, LighthouseFoldingChair,
        BeaconLanternRoom, BeaconTelescope, BeaconControlPanel, BeaconDeckHatch, BeaconSwitchPlate, BeaconFogHorn, BeaconBulbCrate, BeaconOilCans, BeaconAnemometer, BeaconStairwell, BeaconJetpack,
        BeaconGreatLamp, BeaconSpyglass, BeaconDeckStairs,
        LodgeSofaPurple, LodgeSofaOrange, LodgeWingChair, LodgeFishingGear, LodgeIceChest, LodgeStairs,
        LoftStairwell, LoftSofaRed, LoftSofaBlue, LoftRockingHorse, LoftTrunks, LoftBoxes, LoftClothTable,
        LodgeFireplace, LoftChimney,
        PhonesBooth, PhonesReception, PhonesDeskBlock, PhonesCoffeeMachine, PhonesWaterCooler, PhonesArmchair, PhonesSideDesk, PhonesPotPlant, PhonesSofa, PhonesWaitingChairs,
        AgentsBriefingTable, AgentsTube, AgentsCell, AgentsOldDesk, AgentsLabBench, AgentsMissionTerminal, AgentsConsole, AgentsShelf,
        AgentsGreatLift,
        AgentsGridTable,
        PhonesLanding, PhonesCoffeeTable, AgentsSpeakerTower, AgentsFilesDesk, AgentsGearRack,
        GladeFeastTable, GladeBurrow, GladeCliffLedge, GladeRockSteps, GladeRockBank,
        Cafe2Sofa, Cafe2Armchair, Cafe2CoffeeTable, Cafe2ServiceBar, Cafe2JuiceBar, Cafe2Stools, Cafe2FruitTable, Cafe2PottedTree, Cafe2SackTrolley,
        Dock2Speedboat, Dock2Pile, Dock2LanternRock, Dock2TubeStack, Dock2SurfSign, Dock2PicnicTable, Dock2Bench, Dock2Pine, Dock2ArrowSign, Dock2Boulder, Dock2Fountain, Dock2LifeRing,
        Books2Press, Books2EditorDesk, Books2ReceptionDesk, Books2Bookcase, Books2ComputerDesk, Books2Sofa, Books2NoticeBoard,
        Books2FilingCabinet, Books2GameTable, Books2Stool, Books2Post, Books2CoatRack, Books2SideTable,
        Forest2FallCrag, Forest2CaveCrag, Forest2MossyLog, Forest2Stump, Forest2Boulder, Forest2Fern, Forest2WestSign,
        R9ForestCaveMass, R9ForestRockLedge,
        CourtyardCatStatue, CourtyardRockGarden, CourtyardPine, CourtyardStoneLantern,
        PizzaBooth, PizzaKitchenRange, PizzaConveyor, PizzaCounter, PizzaStage, PizzaTankOven, PizzaHostStand, PizzaGreenTable, PizzaSaladBar,
        PetShopAdoptStand, PetShopTreatTower, PetShopGrotto, PetShopFoodMachine, PetShopWagon, PetShopStoneArch, PetShopBigBed,
        PetShopBlueBed, PetShopPetHouse, PetShopEasel, PetShopToyBall, PetShopBowls, PetShopSurfboard, PetShopTray,
        PetParkTreeHouse, PetParkZipTower, PetParkZipPost, PetParkTrough, PetParkHydrant, PetParkSlide, PetParkNoticeBoard, PetParkBeachBall, PetParkHerdingPen,
        FrogBed, FrogHouse, FrogDome, FrogTent, FrogPost, FrogTallPost, FrogClimbingTower, FrogWheel, FrogBall, FrogTree, FrogCondo,
        FrogWaterDish, FrogWaterBottle, FrogDoubleDish, FrogWasher, FrogGroomingChair,
        CoveHutSteps, CoveSurfboardRack, CoveTikiTable, CoveChest, CoveLampPost, CoveStarRock, CoveBinoculars, CoveSurfSpot,
        TunnelCart, TunnelBuffer, TunnelNoticeBoard, TunnelDesk, TunnelStool, TunnelGearRack, TunnelLanternPost, TunnelRockPile, TunnelOreCrate, TunnelCrystalCluster, Tunnel2RockMass, Tunnel2Boulder, Tunnel2IceSpur,
        BoilerTank, BoilerPipes, BoilerCabinet, BoilerCrates, BoilerWorkbench, BoilerCatBasket, BoilerDrums, BoilerCoalBin,
        BoilerFilingCabinets,
        BoilerRedTank, BoilerCrateStack, BoilerPipeLadder,
        PoolLifeguardChair, PoolRingStand, PoolKickboards, PoolLadder, PoolStartBlock, PoolTowelBench, PoolFloat, PoolRulesSign,
        ArcadeCabinetYarnDash, ArcadeCabinetKoiCatcher, LoungeFloorLamp, LoungeBigPlant, LoungeRoundTable, LoungeSnackBar, LoungeDrinksCart, LoungeStageStep, LoungeFloorCushions,
        LoungeWingChair, LoungeClothTable, LoungeLampTable, LoungeDrinksTable, LoungeLeafyPlant, LoungeStandingLamp, LoungeYarnCabinet, LoungeKoiCabinet,
        ClubSpeakerHatch, PlazaManhole, BoilerLadder, PoolLadderUp,
        PeaksLiftStation, PeaksHut, PeaksRunGate, PeaksTrailSign, PeaksTubes, PeaksCrag, PeaksSlideStart1, PeaksSlideStart2, PeaksSlideStart3, PeaksSlideStart4,
        Peaks3Start1, Peaks3Start2, Peaks3Start3, Peaks3Start4, Peaks3TubePile, Peaks3Tube, Peaks3PlankBench, Peaks3PawPost, Peaks3LiftWheel, ChairliftChair, Peaks3Rail, Peaks3Tuft,
        FortWall, FortWallArch, FortTowerRed, FortTowerBlue, FortTurret, FortBalloonPile, FortSandCat, FortBalloonTarget, Fort2Wall, Fort2WallArch, Fort2Corner, Fort2Turret, Fort2KeepRed, Fort2KeepBlue,
        DojoNewGate, DojoNewIncense, DojoNewBonsai, DojoNewStatue, DojoNewLantern, DojoNewDummy,
        DojoFireClosed, DojoWaterClosed, CourtyardSnowBridge,
        SnowFortsTable, SnowFortWall, SnowBannerFire, SnowBannerWater, SnowBannerSnow, SnowBannerLeaf, SnowRefereeStage, SnowBallStack, SnowSled, SnowPine, SnowSwordRack, SnowIceCat, SnowIceCrystals, SnowLantern,
        FireStonesTable2, FireStonesTable3, FireStonesTable4, FireStonesBoard2, FireStonesBoard3, FireStonesBoard4, FireBrazier, FireLavaRocks, FireBanner, FireGong, FireSenseiDais, FireKettle,
        FireCatStatue, FireScoreBoard, FireLantern, FireWoodPile,
        CascadeTable2, CascadeTable3, CascadeTable4, WaterSenseiDais, WaterGong, WaterLantern, WaterReeds, WaterFountain, WaterRocks,
        WaterBanner, WaterCatStatue, WaterScoreBoard, WaterUmbrella, DojoWaterBasin,
        WaterCaveDais, WaterDiverStatue, WaterNinjaStatue, WaterCaveLantern, WaterLegendTablet, WaterRulesTablet, WaterCrystals, SummitTable, SnowNinjaStatueOpen, SnowNinjaStatueCrossed, SnowPouncingCat, SnowScarfCat, WaterNetCat, WaterKoiCat,
        SnowCaveMouth, TuskTable, TuskIcePillar, TuskArch,
        MallEscalator, MallFountain, MallColumn, MallTree, MallPastryCase, MallClothesRack, MallPlanter, MallFoodCounter, MallCafeTable, MallKiosk, MallJuiceKiosk,
        HotelFountain, HotelDesk, HotelChair, HotelColumn, HotelCypress, HotelLuggageCart, HotelRail, HotelJuiceBar, HotelPetBed, HotelSideTable, HotelSofa,
        HotelSnackTable, HotelFloorSign, HotelElevatorUp, HotelElevatorDown, HotelLiftToLobby, HotelLiftToSpa, HotelLiftToRoof, HotelStepBoard, HotelTreadmill, HotelWeights,
        HotelPunchingBag, HotelGymSound, HotelSpaBench, HotelSpaDivider, HotelGroomingChair, HotelGroomingRecliner, HotelVanity, HotelProductShelf,
        HotelShowerCorner, HotelGroomingStool, HotelTowelBasket, HotelRoofPool, HotelRoofBooth, HotelRoofBench, HotelRoofDaybed, HotelRoofDjTable,
        HotelRoofTill, HotelRoofTowels, HotelRoofLounger, HotelRoofSideTable, HotelRoofPlanter,
        ClubDjStage, ClubSpeaker, ClubLightColumn, ClubSofa, ClubArmchair, ClubTable, ClubSignup, ClubGlowPlant,
        BoutiquePalm, BoutiqueClothesRail, BoutiqueSalonChair, BoutiqueVanity, BoutiqueChest, BoutiquePouf, BoutiqueOttoman, BoutiqueGlassesStand, BoutiqueDeskChair,
        BoutiqueMannequin, BoutiqueMannequinBlue, BoutiqueMannequinYellow,
        LaneTree, LaneTreeDark, LaneBlossom, LaneArchPost,
        DoorwayCafe, DoorwayClothes, DoorwayClub, DoorwayPetshop, DoorwayHotel, DoorwayMall, DoorwayPizza, DoorwayDojo, DoorwaySlidingFire, DoorwaySlidingCold,
        DoorwaySlidingWater, DoorwayToPark, DoorwayArch, DoorwayToPetshop, DoorwayParkShop, DoorwayBoilerPool, DoorwayLighthouse, DoorwayLodge,
        DoorwayPhones, DoorwayLodgeOut, DoorwaySlidingPhones, DoorwayToPool, DoorwayToTunnels, DoorwayToPavilion, BoilerWallLadder, LighthouseIronStairs,
        BeaconIronStairs,
        DoorwayOutCafe, DoorwayOutClothes, DoorwayOutClub, DoorwayOutPizza, DoorwayOutPetshop, DoorwayOutHotel, DoorwayOutMall, DoorwayOutLighthouse,
        DoorwayOutBooks,
        DoorwayOutBoiler,
    ];

    /// <summary>The kinds made of ice or snow, or played with on it: an overlay that adds one of them is winter's (<see cref="RoomOverlay.BringsWinter"/>).</summary>
    public static IReadOnlySet<string> Wintry { get; } = new HashSet<string>(StringComparer.Ordinal)
    {
        HockeyNet, Puck, IcePatch, RinkBoard, Rink2BoardBack, Rink2BoardSide, Rink2BoardFront, Rink2GatePost, Rink2Sill, Rink2Net,
        SnowCat, CourtyardSnowBridge, SnowFortsTable, SnowFortWall, SnowBannerFire, SnowBannerWater, SnowBannerSnow, SnowBannerLeaf,
        SnowRefereeStage, SnowBallStack, SnowSled, SnowPine, SnowSwordRack, SnowIceCat, SnowIceCrystals, SnowLantern,
        SnowNinjaStatueOpen, SnowNinjaStatueCrossed, SnowPouncingCat, SnowScarfCat, SnowCaveMouth, TuskTable, TuskIcePillar, Tunnel2IceSpur,
    };
}
