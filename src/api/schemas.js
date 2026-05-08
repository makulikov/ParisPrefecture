'use strict';

const { z } = require('zod');

const profileSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  birthDate: z.string().optional(),         // YYYY-MM-DD
  birthPlace: z.string().optional(),
  address: z.string().optional(),
  postalCode: z.string().optional(),
  city: z.string().optional(),
  passport: z.string().optional(),
  visa: z.string().optional(),
  agdref: z.string().optional(),
  // Free-form additional CSS-selector → value map for non-standard fields.
  custom: z.record(z.string()).optional(),
}).passthrough();

const filtersSchema = z.object({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  // 0=Sunday … 6=Saturday
  days: z.array(z.number().int().min(0).max(6)).optional(),
  timeSlots: z.array(z.object({
    from: z.string().regex(/^\d{1,2}:\d{2}$/),
    to: z.string().regex(/^\d{1,2}:\d{2}$/),
  })).optional(),
  useEarliestSlot: z.boolean().optional(),
}).passthrough();

const createRequestSchema = z.object({
  prefectureUrl: z.string().url(),
  profile: profileSchema,
  filters: filtersSchema.optional().default({}),
  autoSubmit: z.boolean().optional().default(false),
  maxAttempts: z.number().int().min(1).max(50).optional().default(5),
  telegramChatId: z.string().optional().nullable(),
});

const updateRequestSchema = z.object({
  status: z.enum(['pending', 'cancelled']).optional(),
  profile: profileSchema.optional(),
  filters: filtersSchema.optional(),
  autoSubmit: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(50).optional(),
  telegramChatId: z.string().nullable().optional(),
}).strict();

module.exports = { createRequestSchema, updateRequestSchema, profileSchema, filtersSchema };
