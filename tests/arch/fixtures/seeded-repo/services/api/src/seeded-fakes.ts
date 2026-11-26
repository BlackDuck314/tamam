// SEEDED VIOLATION (S1-25): a production entrypoint wiring test doubles.
import { StubDrafter } from "../../composer/src/testing";
import { FakeRuntime } from "../../tam-runtime/src/testing";
export const X = [StubDrafter, FakeRuntime];
