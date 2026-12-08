import type { TrackingEvent } from "../../tools/translator/shared/events/tracking-events.ts";
import type { TranslationEvent } from "../../tools/translator/shared/events/translation-events.ts";
import type { IdentityEvent } from "./identity-events.ts";

/** Hợp mọi domain event của app; thêm event của context khác vào đây. */
export type DomainEvent = TrackingEvent | TranslationEvent | IdentityEvent;
export type DomainEventType = DomainEvent["type"];
