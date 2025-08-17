import { NextRequest, NextResponse } from 'next/server';
import { generateObject } from 'ai';
import { createGroq } from '@ai-sdk/groq';
import { ACORD_PROMPT } from '@/lib/prompt';
import { AcordSchemaRelaxed, type AcordResponseRelaxed } from '@/lib/schema';

const GROQ_API_KEY = process.env.GROQ_API_KEY!;

// Groq accepts images only. Client converts PDFs to images.
export const runtime = 'edge';

// Helper to convert uploaded image files to data URLs
async function fileToDataUrl(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Edge-compatible base64 encoding
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa !== 'undefined' ? btoa(binary) : Buffer.from(binary, 'binary').toString('base64');
  const mediaType = file.type || 'application/octet-stream';
  return `data:${mediaType};base64,${base64}`;
}

type AcordResponse = AcordResponseRelaxed;

// Removed unused helper (we build messages directly in POST)

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    // Accept only images (client should convert PDFs to images)
    const allFiles = [
      ...formData.getAll('file'),
      ...formData.getAll('files'),
    ];

    const inputFiles = (allFiles as unknown[]).filter((f): f is File => f instanceof File);
    if (inputFiles.length === 0) {
      return NextResponse.json({ error: 'No files uploaded' }, { status: 400 });
    }

    // Only accept images
    const imageFiles = inputFiles.filter((f) =>
      ['image/png', 'image/jpeg', 'image/jpg'].includes(f.type)
    );

    if (imageFiles.length === 0) {
      return NextResponse.json({ 
        error: 'Only images (PNG/JPEG) are supported. Please convert PDFs to images in your browser first.' 
      }, { status: 400 });
    }

    if (imageFiles.length > 5) {
      return NextResponse.json({ error: 'Maximum 5 images allowed' }, { status: 400 });
    }

    // Convert images to data URLs
    const imageDataUrls = await Promise.all(imageFiles.map((f) => fileToDataUrl(f)));

    // Build messages with images for Groq. Add strict anti-empty-object rule.
    const prompt = `${ACORD_PROMPT}\n\nSTRICT OUTPUT RULE: If the document is not an ACORD 25, output exactly: null. Do NOT output an empty object, do NOT set all fields to null, and do NOT include arrays unless they contain real extracted values.`;

    const messages = [
      {
        role: 'system' as const,
        content: prompt,
      },
      {
        role: 'user' as const,
        content: [
          ...imageDataUrls.map((dataUrl) => ({ type: 'image' as const, image: dataUrl })),
        ],
      },
    ];

    const groq = createGroq({ apiKey: GROQ_API_KEY });
    const models = [
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'meta-llama/llama-4-maverick-17b-128e-instruct',
    ];

    // Normalize essentially empty outputs to null (prevents meaningless all-null JSON)
    const isEffectivelyEmpty = (obj: AcordResponse): boolean => {
      if (obj === null) return true;
      const ci = obj.certificate_information;
      const insurers = obj.insurers ?? [];
      const policies = obj.policies ?? [];
      const prod = obj.producer_information;
      const allNull = (v: unknown) => v === null || v === undefined || v === '';
      const ciEmpty = !ci || [
        ci.certificate_holder,
        ci.certificate_number,
        ci.revision_number,
        ci.issue_date,
      ].every(allNull);
      const prodEmpty = !prod || (
        (!prod.primary_details || [
          prod.primary_details.full_name,
          prod.primary_details.email_address,
          prod.primary_details.doing_business_as,
        ].every(allNull)) &&
        (!prod.contact_information || [
          prod.contact_information.phone_number,
          prod.contact_information.fax_number,
          prod.contact_information.license_number,
        ].every(allNull)) &&
        (!prod.address_details || [
          prod.address_details.address_line_1,
          prod.address_details.address_line_2,
          prod.address_details.address_line_3,
          prod.address_details.city,
          prod.address_details.state,
          prod.address_details.zip_code,
          // country may default to 'USA'; ignore for emptiness
        ].every(allNull))
      );
      return ciEmpty && insurers.length === 0 && policies.length === 0 && prodEmpty;
    };

    for (const modelName of models) {
      try {
        console.log(`Attempting Groq model: ${modelName}`);
        const { object } = await generateObject({
          model: groq(modelName),
          schema: AcordSchemaRelaxed.nullable(),
          temperature: 0,
          topP: 1,
          maxOutputTokens: 8141,
          messages,
        });
        console.log(`✅ Groq success with model: ${modelName}`);
        const normalized: AcordResponse = isEffectivelyEmpty(object) ? null : object;
        return NextResponse.json({ data: normalized });
      } catch (err) {
        console.error(`❌ Groq error with model ${modelName}:`, (err as Error)?.message || err);
        if (modelName === models[models.length - 1]) {
          return NextResponse.json(
            { error: `Groq analyze error: ${String((err as Error | undefined)?.message || err)}` },
            { status: 400 }
          );
        }
        console.log('🔄 Falling back to next Groq model...');
      }
    }
    // Should not reach here
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    return NextResponse.json({ error: `Groq analyze error: ${message}` }, { status: 400 });
  }
}


