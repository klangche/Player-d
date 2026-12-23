// The role of the signed-in user, for hiding what it may not do. The zone
// app checks every call itself.

import { createContext, useContext } from "react";
import { atLeast, type Role } from "./api";

export const RoleContext = createContext<Role>("superadmin");

export function useCan(needed: Role): boolean {
  return atLeast(useContext(RoleContext), needed);
}
