import { runTotulContract } from "@tamam/totul-port/contract";
import { harness, makeSim } from "./helpers.js";

// FR-TA-5 / T-TA-05: the shared contract suite, green against TotulSim.
runTotulContract("TotulSim", async () => harness(makeSim()));
