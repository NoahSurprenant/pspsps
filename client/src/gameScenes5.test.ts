import { testScenes } from "./gameScenes";
import { wearSetUps } from "./wearPoses";

testScenes("what cats wear over one another", Object.fromEntries(Object.entries(wearSetUps).filter(([name]) => name.includes(" and "))));
