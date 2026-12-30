import { gameSetUps } from "./gamePoses";
import { testScenes } from "./gameScenes";

testScenes("the other games", Object.fromEntries(Object.entries(gameSetUps).filter(([name]) => /^(?!Alpine Slide|Island Flight)/.test(name))), ["desk", "phone"]);
