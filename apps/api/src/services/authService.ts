import { jwtVerify, SignJWT } from 'jose';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { envConfig } from '../config.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

const secretKey = new TextEncoder().encode(envConfig.jwtSecret);

export async function signUserToken(user: AuthUser): Promise<string> {
  return new SignJWT({
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${envConfig.sessionTtlHours}h`)
    .sign(secretKey);
}

export async function verifyUserToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    if (!payload.sub || typeof payload.email !== 'string' || typeof payload.name !== 'string') {
      return null;
    }
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: typeof payload.role === 'string' ? payload.role : 'researcher',
    };
  } catch {
    return null;
  }
}

export async function resolveOptionalUser(request: FastifyRequest): Promise<AuthUser | null> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return verifyUserToken(token);
}

export async function requireAuthenticatedUser(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthUser | null> {
  const user = await resolveOptionalUser(request);
  if (!user) {
    await reply.code(401).send({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication token missing or invalid. Sign in via POST /api/auth/login.',
      },
    });
    return null;
  }
  return user;
}
