export const trackingAssets: ReadonlyArray<{readonly dest: string; readonly src: string}>
export const prepareTrackingAssets: () => Promise<string[]>
export const wideFaceTrackingAsset: {readonly dest: string; readonly src: string}
export const prepareWideFaceTrackingAsset: () => Promise<string>
