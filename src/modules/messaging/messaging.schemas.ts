import { z } from "zod";

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

// FR-MSG-02: client polls this on a 5-10s interval; `after` is a keyset
// cursor (last-seen message id) so repeated polls are cheap.
export const listMessagesQuerySchema = z.object({
  after: z.string().uuid().optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});
