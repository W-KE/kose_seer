/** 16 opaque wire bytes, persisted losslessly as canonical 32-character hex. */
export declare function NewSessionKey(): string;
export declare function SessionKeyToWire(key: string | undefined): Buffer;
export declare function SessionKeyFromWire(wire: Buffer | undefined): string;
//# sourceMappingURL=SessionToken.d.ts.map