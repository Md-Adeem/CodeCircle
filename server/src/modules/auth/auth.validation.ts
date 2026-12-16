import { z } from 'zod';
export const emailSchema=z.string().trim().email().max(254).transform(v=>v.toLowerCase());
export const passwordSchema=z.string().min(12,'Use at least 12 characters').max(128);
const reserved=/^(admin|administrator|moderator|support|codecircle|staff|founder|system|official)([_.-]?\d+)?$/i;
export const usernameSchema=z.string().trim().min(3).max(24).regex(/^[A-Za-z][A-Za-z0-9_]*$/,'Start with a letter; use letters, digits and underscores').refine(v=>!reserved.test(v),'Choose a different username');
export const registerSchema=z.object({email:emailSchema,username:usernameSchema,password:passwordSchema,inviteCode:z.string().max(128).optional()}).strict();
export const loginSchema=z.object({email:emailSchema,password:z.string().min(1).max(128),totp:z.string().regex(/^\d{6}$/).optional()}).strict();
export const verifySchema=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:z.string().min(1).max(128)}).strict();
export const resendSchema=z.object({email:emailSchema,password:z.string().min(1).max(128)}).strict();
