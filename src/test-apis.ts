import { GoogleGenAI } from '@google/genai';

async function main() {
  const ai = new GoogleGenAI({ vertexai: true, project: 'alludiumai-backend', location: 'global' });
  
  // Basic call first - does Gemini work at all?
  console.log('--- Basic Gemini call ---');
  const basic = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: 'What is the capital of Ireland? One word answer.',
  });
  console.log('Basic:', basic.text);

  // Now with search grounding
  console.log('\n--- Gemini with Search grounding ---');
  const search = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: 'What is the current air quality index in Dublin, Ireland today?',
    config: { tools: [{ googleSearch: {} }] }
  });
  console.log('Search:', search.text?.substring(0, 500));
  
  // Now with Maps grounding  
  console.log('\n--- Gemini with Maps grounding ---');
  try {
    const maps = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: 'Find pharmacies near Blackrock, Dublin, Ireland',
      config: { tools: [{ googleMaps: {} }] }
    });
    console.log('Maps:', maps.text?.substring(0, 500));
  } catch (e) {
    console.log('Maps error:', e.message?.substring(0, 200));
    
    // Try different model
    console.log('\n--- Trying gemini-2.0-flash for Maps ---');
    try {
      const maps2 = await ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: 'Find pharmacies near Blackrock, Dublin, Ireland',
        config: { tools: [{ googleMaps: {} }] }
      });
      console.log('Maps (2.0):', maps2.text?.substring(0, 500));
    } catch (e2) {
      console.log('Maps 2.0 error:', e2.message?.substring(0, 200));
    }
  }
}

main().catch(console.error);
