import { z } from 'zod';

export const PaymentCompletionRequestSchema = z.object({
  category_id: z.string().uuid(),
  period_id: z.string().uuid(),
  completed: z.boolean(),
});

export type PaymentCompletionRequest = z.infer<
  typeof PaymentCompletionRequestSchema
>;

export type PaymentCompletionResponse = {
  category_id: string;
  period_id: string;
  completed: boolean;
};
