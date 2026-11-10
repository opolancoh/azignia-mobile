import { limits } from './limits';

/**
 * Shape rules for kinds of values any feature can use. Each matches an API attribute
 * (azignia-api Shared/Validation), so a value never passes here and fails there.
 * Rules answer true or false; the feature's form validator picks the message.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `name@domain.tld`, no spaces, at most 254 characters. API: `[Email]`. Pass the trimmed value. */
export const isEmail = (value: string): boolean => value.length <= limits.emailMax && EMAIL.test(value);

/** Identity's password rule: length only. */
export const isPassword = (value: string): boolean =>
  value.length >= limits.passwordMin && value.length <= limits.passwordMax;

/** `#RRGGBB`. API: `[HexColor]`. */
export const isHexColor = (value: string): boolean => /^#[0-9A-Fa-f]{6}$/.test(value);

/** Digits only, of the code length. */
export const isCode = (value: string): boolean => new RegExp(`^\\d{${limits.codeLength}}$`).test(value);

/** At least one letter, digit or symbol (an emoji counts; "..." doesn't). API: `[Readable]`. */
export const isReadable = (value: string): boolean => /[\p{L}\p{Nd}\p{So}]/u.test(value);

/** The circle colors a person can pick (D131): keys, drawn by the palette's `avatars`. API: Tenancy `AvatarColors`. */
export const avatarColors = ['ocean', 'indigo', 'violet', 'pink', 'rose', 'orange', 'amber', 'green', 'mint', 'slate'] as const;
export type AvatarColor = (typeof avatarColors)[number];
export const defaultAvatarColor: AvatarColor = 'ocean';

export const isAvatarColor = (value: unknown): value is AvatarColor => avatarColors.includes(value as AvatarColor);

/** The key to draw: the person's, or the default when it's missing or one this version doesn't know. */
export const avatarKey = (value?: string | null): AvatarColor => (isAvatarColor(value) ? value : defaultAvatarColor);

/** Not empty after trimming. */
export const isFilled = (value: string): boolean => value.trim().length > 0;
