// SEEDED VIOLATION (E8): the deck service (internal state only) importing the Actor, the composer and the Totul write port.
import type { Y } from "../../core-actor/src/allowed";
import type { Composer } from "../../composer/src/index";
import type { W } from "../../../packages/totul-port/src/write";
export type Z = [Y, Composer, W];
