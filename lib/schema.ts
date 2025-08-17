import { z } from 'zod';

// Stricter schema for Gemini; Groq can use a relaxed variant if needed
export const AcordSchemaStrict = z.object({
  certificate_information: z.object({
    certificate_holder: z.string(),
    certificate_number: z.string(),
    revision_number: z.string().nullable(),
    issue_date: z.string(),
  }),
  insurers: z
    .array(
      z.object({
        insurer_letter: z.string(),
        insurer_name: z.string(),
        naic_code: z.string().nullable(),
      })
    )
    .default([]),
  policies: z
    .array(
      z.object({
        policy_information: z.object({
          policy_type: z.string(),
          policy_number: z.string(),
          effective_date: z.string(),
          expiry_date: z.string(),
        }),
        insurer_letter: z.string(),
        coverages: z
          .array(
            z.object({
              limit_type: z.string(),
              limit_value: z.number(),
            })
          )
          .default([]),
      })
    )
    .default([]),
  producer_information: z.object({
    primary_details: z.object({
      full_name: z.string().nullable(),
      email_address: z.string().nullable(),
      doing_business_as: z.string().nullable(),
    }),
    contact_information: z.object({
      phone_number: z.string(),
      fax_number: z.string().nullable(),
      license_number: z.string().nullable(),
    }),
    address_details: z.object({
      address_line_1: z.string(),
      address_line_2: z.string().nullable(),
      address_line_3: z.string().nullable(),
      city: z.string(),
      state: z.string(),
      zip_code: z.string(),
      country: z.literal('USA'),
    }),
  }),
});

export type AcordResponseStrict = z.infer<typeof AcordSchemaStrict> | null;

// Relaxed schema used for Groq to tolerate partials
export const AcordSchemaRelaxed = z
  .object({
    certificate_information: z
      .object({
        certificate_holder: z.string().optional().nullable(),
        certificate_number: z.string().optional().nullable(),
        revision_number: z.string().optional().nullable(),
        issue_date: z.string().optional().nullable(),
      })
      .optional(),
    insurers: z
      .array(
        z.object({
          insurer_letter: z.string().optional().nullable(),
          insurer_name: z.string().optional().nullable(),
          naic_code: z.string().optional().nullable(),
        })
      )
      .optional()
      .default([]),
    policies: z
      .array(
        z.object({
          policy_information: z
            .object({
              policy_type: z.string().optional().nullable(),
              policy_number: z.string().optional().nullable(),
              effective_date: z.string().optional().nullable(),
              expiry_date: z.string().optional().nullable(),
            })
            .optional(),
          insurer_letter: z.string().optional().nullable(),
          coverages: z
            .array(
              z.object({
                limit_type: z.string().optional().nullable(),
                limit_value: z.number().optional().nullable(),
              })
            )
            .optional()
            .default([]),
        })
      )
      .optional()
      .default([]),
    producer_information: z
      .object({
        primary_details: z
          .object({
            full_name: z.string().optional().nullable(),
            email_address: z.string().optional().nullable(),
            doing_business_as: z.string().optional().nullable(),
          })
          .optional(),
        contact_information: z
          .object({
            phone_number: z.string().optional().nullable(),
            fax_number: z.string().optional().nullable(),
            license_number: z.string().optional().nullable(),
          })
          .optional(),
        address_details: z
          .object({
            address_line_1: z.string().optional().nullable(),
            address_line_2: z.string().optional().nullable(),
            address_line_3: z.string().optional().nullable(),
            city: z.string().optional().nullable(),
            state: z.string().optional().nullable(),
            zip_code: z.string().optional().nullable(),
            country: z.string().optional().nullable(),
          })
          .optional(),
      })
      .optional(),
  })
  .nullable();

export type AcordResponseRelaxed = z.infer<typeof AcordSchemaRelaxed> | null;


