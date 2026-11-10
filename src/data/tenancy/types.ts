import type { Id } from '@/core/types';
import type { AvatarColor } from '@/core/validation/rules';

export type TenantRole = 'admin' | 'member';
export type TenantType = 'personal' | 'organization';

/** GET /me */
export interface Me {
  id: Id;
  email: string;
  displayName: string;
  /** IANA zone; decides when Today starts. */
  timeZone: string;
  /** "en" or "es" */
  language: string;
  /** A circle color key (D131), always set. */
  avatarColor: string;
  tenantRole: TenantRole;
  /** A personal tenant has no name and is never shown. */
  tenant: { id: Id; type: TenantType; name: string | null };
  /** "support" or "admin" for the people who run Azignia: they see the Network log. Absent for everyone else. */
  platformRole?: 'support' | 'admin';
}

/** PATCH /me: none can be cleared. */
export interface UpdateMeRequest {
  displayName?: string;
  timeZone?: string;
  language?: string;
  avatarColor?: AvatarColor;
}
