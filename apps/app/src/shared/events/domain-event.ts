import type { TrackingEvent } from "./tracking-events.ts";
import type { TranslationEvent } from "./translation-events.ts";

/** Hợp mọi domain event của app; thêm event của context khác vào đây. */
export type DomainEvent = TrackingEvent | TranslationEvent;
export type DomainEventType = DomainEvent["type"];
