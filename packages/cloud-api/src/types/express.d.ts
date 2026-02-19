declare global {
  namespace Express {
    interface Request {
      auth?: {
        oid: string;
        tid: string;
        email: string;
      };
      tenantId?: string;
      userId?: string;
      userRole?: string;
      requestId?: string;
    }
  }
}

export {};
