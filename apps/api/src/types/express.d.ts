import type { Role } from "@arenaku/shared";

export interface AuthContext {
  user: {
    id: string;
    email: string;
    name: string;
    role: Role;
  };
  session: {
    id: string;
    csrfToken: string;
  };
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
    }
  }
}

export {};
