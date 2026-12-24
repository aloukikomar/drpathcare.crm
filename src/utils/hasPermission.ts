// src/utils/hasPermission.ts

import type { PermissionKey } from "./permissions";

export function hasPermission(
  user: any,
  permission: PermissionKey
): boolean {
  if (!user) return false;

  // 1️⃣ Full access roles
  if (user.role?.view_all === true) return true;

  // 2️⃣ User-level custom permissions (the API sends them as `custome_permissions`)
  const custom = user.custom_permissions ?? user.custome_permissions;
  if (Array.isArray(custom) && custom.includes(permission)) return true;

  // 3️⃣ Role permissions
  if (Array.isArray(user.role?.permissions)) {
    return user.role.permissions.includes(permission);
  }

  return false;
}
