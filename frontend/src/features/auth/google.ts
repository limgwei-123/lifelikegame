// Metro resolves google.native.ts on devices; browsers never import native SDKs.
export { googleAvailability, requestGoogleToken } from './google.web';
