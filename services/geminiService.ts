
import { GoogleGenAI, Type } from "@google/genai";
import { User, RecognitionResult } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const recognizeFace = async (
  currentPhoto: string, 
  registeredUsers: User[]
): Promise<RecognitionResult> => {
  if (registeredUsers.length === 0) {
    return { recognized: false, name: '', confidence: 0, wearingMask: false, message: "Empty database." };
  }

  const getBase64Data = (base64: string) => base64.split(',')[1];

  const currentPart = {
    inlineData: {
      mimeType: 'image/jpeg',
      data: getBase64Data(currentPhoto),
    },
  };

  const referenceMetadata = registeredUsers.map(user => `Name: ${user.name}`).join("\n");
  const referencePhotos = registeredUsers.map(user => ({
    inlineData: {
      mimeType: 'image/jpeg',
      data: getBase64Data(user.photo),
    }
  }));

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: [
      {
        parts: [
          { text: "ROLE: Security Biometric Engine. COMPARE 'Current Scan' to 'Authorized Database'. Detect masks or face coverings. Return JSON." },
          { text: `DATABASE METADATA:\n${referenceMetadata}` },
          ...referencePhotos,
          { text: "CURRENT SCAN:" },
          currentPart
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recognized: { type: Type.BOOLEAN },
          name: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          wearingMask: { type: Type.BOOLEAN }
        },
        required: ["recognized", "name", "confidence", "wearingMask"]
      },
    },
  });

  try {
    return JSON.parse(response.text || '{}') as RecognitionResult;
  } catch (error) {
    return { recognized: false, name: '', confidence: 0, wearingMask: false };
  }
};
