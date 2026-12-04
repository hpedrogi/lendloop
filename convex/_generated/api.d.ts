/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as automation from "../automation.js";
import type * as http from "../http.js";
import type * as lib_activity from "../lib/activity.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_availability from "../lib/availability.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_dashboard from "../lib/dashboard.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_feedback from "../lib/feedback.js";
import type * as lib_hmac from "../lib/hmac.js";
import type * as lib_idempotency from "../lib/idempotency.js";
import type * as lib_images from "../lib/images.js";
import type * as lib_lifecycle from "../lib/lifecycle.js";
import type * as lib_listings from "../lib/listings.js";
import type * as lib_notifications from "../lib/notifications.js";
import type * as lib_reminders from "../lib/reminders.js";
import type * as lib_transitions from "../lib/transitions.js";
import type * as lib_trust from "../lib/trust.js";
import type * as lib_validators from "../lib/validators.js";
import type * as loans from "../loans.js";
import type * as notifications from "../notifications.js";
import type * as seed from "../seed.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  automation: typeof automation;
  http: typeof http;
  "lib/activity": typeof lib_activity;
  "lib/auth": typeof lib_auth;
  "lib/availability": typeof lib_availability;
  "lib/constants": typeof lib_constants;
  "lib/dashboard": typeof lib_dashboard;
  "lib/dates": typeof lib_dates;
  "lib/feedback": typeof lib_feedback;
  "lib/hmac": typeof lib_hmac;
  "lib/idempotency": typeof lib_idempotency;
  "lib/images": typeof lib_images;
  "lib/lifecycle": typeof lib_lifecycle;
  "lib/listings": typeof lib_listings;
  "lib/notifications": typeof lib_notifications;
  "lib/reminders": typeof lib_reminders;
  "lib/transitions": typeof lib_transitions;
  "lib/trust": typeof lib_trust;
  "lib/validators": typeof lib_validators;
  loans: typeof loans;
  notifications: typeof notifications;
  seed: typeof seed;
  tools: typeof tools;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
