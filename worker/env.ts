import type { Context } from "hono";
import type { Role } from "./domain";

export interface Env { DB: D1Database; SHOP?: D1Database }
export interface User { id: number; email: string; name: string; role: Role }
export type AppEnv = { Bindings: Env; Variables: { user: User } };
export type C = Context<AppEnv>;
