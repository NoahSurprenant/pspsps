import { testScenes } from "./gameScenes";
import { wearSetUps } from "./wearPoses";

testScenes("what cats and frogs wear", Object.fromEntries(Object.entries(wearSetUps).filter(([name]) => !name.includes(" and "))));
