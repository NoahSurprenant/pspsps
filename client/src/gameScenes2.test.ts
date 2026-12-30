import { gameSetUps } from "./gamePoses";
import { testScenes } from "./gameScenes";

testScenes("the island's flights", Object.fromEntries(Object.entries(gameSetUps).filter(([name]) => /^Island Flight/.test(name))), ["desk", "phone"]);
