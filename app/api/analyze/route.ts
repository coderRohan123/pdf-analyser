import { NextRequest, NextResponse } from 'next/server';
import { PDFDocument } from 'pdf-lib';
import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { ACORD_PROMPT } from '@/lib/prompt';
import { AcordSchemaStrict, type AcordResponseStrict } from '@/lib/schema';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;

export const runtime = 'edge';

// Server-side safety net: truncate to first 5 pages (if client-side truncation fails)
async function truncatePDFToFivePagesBuffer(inputBytes: Uint8Array): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(inputBytes);
  const pageCount = pdfDoc.getPageCount();
  if (pageCount <= 5) return inputBytes;
  const newPdf = await PDFDocument.create();
  const indices = [0,1,2,3,4];
  const copy = await newPdf.copyPages(pdfDoc, indices.filter(i => i < pageCount));
  copy.forEach(p => newPdf.addPage(p));
  return await newPdf.save();
}

// Use shared strict schema
type AcordResponse = AcordResponseStrict;

// Gemini API call function via Next.js AI SDK with fallback strategy
async function callGeminiUsingAiSdk(pdfBytes: Uint8Array): Promise<AcordResponse> {
  if (!GEMINI_API_KEY || GEMINI_API_KEY.trim() === '') {
    throw new Error('GEMINI_API_KEY is not set in environment variables');
  }

  const prompt = ACORD_PROMPT;

  const googleProvider = createGoogleGenerativeAI({ apiKey: GEMINI_API_KEY });
  
  // Model fallback strategy: try flash-lite first, then flash
  const models = ['gemini-2.5-flash-lite', 'gemini-2.5-flash'];
  
  for (const modelName of models) {
    try {
      console.log(`Attempting with model: ${modelName}`);
      
      const { object } = await generateObject({
        model: googleProvider(modelName),
        schema: AcordSchemaStrict.nullable(),
        temperature: 0,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'file', data: pdfBytes, mediaType: 'application/pdf' },
            ],
          },
        ],
      });

      console.log(`✅ Success with model: ${modelName}`);
      return object;
    } catch (err) {
      console.error(`❌ Error with model ${modelName}:`, (err as Error)?.message || err);
      
      // If this is the last model, throw the error
      if (modelName === models[models.length - 1]) {
        throw new Error(
          `Failed to get response from both Gemini models. Last error: ${String(
            (err as Error | undefined)?.message || err
          )}`
        );
      }
      
      // Otherwise, continue to next model
      console.log(`🔄 Falling back to next model...`);
    }
  }
  
  // This should never be reached due to the throw in the last iteration
  throw new Error('Unexpected: No models were attempted');
}

export async function POST(req: NextRequest) {
  try {
    // Parse file upload from form-data
    const formData = await req.formData();

    // Validate file type
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    if (file.type !== 'application/pdf') {
      return NextResponse.json({ error: 'Uploaded file must be a PDF' }, { status: 400 });
    }

    // Constrain upload size to keep memory usage low for concurrency
    const maxBytes = 4 * 1024 * 1024; // 4 MB
    if (file.size > maxBytes) {
      return NextResponse.json({ error: 'File too large. Max 4MB.' }, { status: 400 });
    }

    // In-memory processing to improve concurrency
    const originalBytes = new Uint8Array(await file.arrayBuffer());
    const processedBytes = await truncatePDFToFivePagesBuffer(originalBytes);

    // Call Gemini via Next.js AI SDK
    const json = await callGeminiUsingAiSdk(processedBytes);
    return NextResponse.json({ data: json });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    const normalizedMessage = message.includes('GEMINI_API_KEY')
      ? 'API key configuration error'
      : message.includes('not a valid PDF')
      ? 'The uploaded file is not a valid PDF'
      : `Error processing PDF: ${message}`;

    return NextResponse.json({ error: normalizedMessage }, { status: 400 });
  }
}
