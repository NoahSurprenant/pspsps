import { gameSetUps } from "./gamePoses";
import { testScenes } from "./gameScenes";

testScenes("the slide", Object.fromEntries(Object.entries(gameSetUps).filter(([name]) => /^Alpine Slide/.test(name))));
