
// Replaces geminiService.ts
// Fix: Reverted to namespace import because face-api.js does not provide a default export.
import * as faceapi from 'https://esm.sh/@vladmandic/face-api';
import { User, RecognitionResult } from "../types";

let modelsLoaded = false;

const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
const DESCRIPTOR_DELIMITER = "|#|";

export const initModels = async () => {
  if (modelsLoaded) return;
  try {
    // Property 'nets' is accessible via the namespace
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    modelsLoaded = true;
    console.log("Local AI Models Loaded Successfully");
  } catch (error) {
    console.error("Failed to load local AI models:", error);
    throw new Error("Local AI Initialization Failed. Check internet connection.");
  }
};

const base64ToImage = (base64: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    
    // Safety check: if the base64 string contains packed descriptor data, strip it
    const cleanBase64 = base64.includes(DESCRIPTOR_DELIMITER) 
      ? base64.split(DESCRIPTOR_DELIMITER)[0] 
      : base64;
      
    img.src = cleanBase64;
  });
};

export const recognizeFaceLocal = async (
  currentPhoto: string, 
  registeredUsers: User[]
): Promise<RecognitionResult> => {
  await initModels();

  const img = await base64ToImage(currentPhoto);
  
  // Use a lower minConfidence (0.35) to allow detection in low light/blur
  const detectionOptions = new (faceapi as any).SsdMobilenetv1Options({ minConfidence: 0.35 });
  
  const detection = await (faceapi as any).detectSingleFace(img, detectionOptions)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) {
    return { 
      recognized: false, 
      name: '', 
      confidence: 0, 
      wearingMask: false, 
      message: "No face detected. Try increasing light or holding still." 
    };
  }

  const currentDescriptor = detection.descriptor;

  if (registeredUsers.length === 0) {
    return { 
      recognized: false, 
      name: '', 
      confidence: 0, 
      wearingMask: false, 
      message: "Neural database is empty.",
      descriptor: Array.from(currentDescriptor)
    };
  }

  // Find the best match using Euclidean distance
  let bestMatch = { name: 'Unknown', distance: 1.0, userId: '' };

  for (const user of registeredUsers) {
    if (!user.descriptor) continue;
    
    const distance = (faceapi as any).euclideanDistance(currentDescriptor, new Float32Array(user.descriptor));
    if (distance < bestMatch.distance) {
      bestMatch = { name: user.name, distance, userId: user.id };
    }
  }

  // Adjusted Threshold: 0.68 (More lenient for challenging environments)
  // Higher distance threshold = easier to match but higher risk of false positives.
  const threshold = 0.68;
  const recognized = bestMatch.distance < threshold;
  
  // Normalized confidence for UI display
  const confidence = Math.max(0, 1 - (bestMatch.distance / threshold));

  return {
    recognized,
    name: recognized ? bestMatch.name : '',
    confidence: recognized ? confidence : 0,
    wearingMask: false, 
    message: recognized ? "Identity Verified" : "Face not recognized. Adjust lighting.",
    descriptor: Array.from(currentDescriptor)
  };
};
