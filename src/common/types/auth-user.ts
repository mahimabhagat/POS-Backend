import { Role } from './role.enum';

export interface AuthUser {
  userId: string;
  email: string;
  role: Role;
  merchantId: string;
  storeId: string | null;
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  merchantId: string;
  storeId: string | null;
}
