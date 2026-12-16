import {FaceDetector, FaceLandmarker, PoseLandmarker} from '@mediapipe/tasks-vision'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import {CAMERA_POSITION_LIMIT, CAMERA_SENSITIVITY} from './constants'
import {createFacePose} from './face-pose'
import {createBodyPose} from './body-pose'
import {createWideFaceDetection, type FindFace} from './create-wide-face-detection'

interface FaceFrame {
  readonly type: 'frame'
  readonly bitmap: ImageBitmap
  readonly timestamp: number
}

interface FaceStart {
  readonly fullPositionRange?: boolean
  readonly type: 'start'
  readonly pose: boolean
  readonly wideFaceDetection?: boolean
}

let findFace: FindFace | null = null
let landmarker: FaceLandmarker | null = null
let body: PoseLandmarker | null = null
const FRAME_CENTER = 0.5
let positionLimit = 1
const positionOf = (center: number, length: number) =>
  Math.max(
    -positionLimit,
    Math.min(positionLimit, (FRAME_CENTER - center / length) * CAMERA_SENSITIVITY),
  )
const createFaceFinder = async (
  filename: string,
  loaderPath = new URL(loader, location.href),
): Promise<FindFace> => {
  const detector = await FaceDetector.createFromOptions(
    {
      wasmBinaryPath: new URL(binary, location.href).href,
      wasmLoaderPath: loaderPath.href,
    },
    {
      baseOptions: {
        delegate: 'CPU',
        modelAssetPath: new URL(`/tracking-runtime/${filename}`, location.href).href,
      },
      minDetectionConfidence: 0.65,
      runningMode: 'VIDEO',
    },
  )
  return (bitmap, timestamp) => {
    const {detections} = detector.detectForVideo(bitmap, timestamp)
    let largest: NonNullable<(typeof detections)[number]['boundingBox']> | null = null
    for (const {boundingBox: box} of detections) {
      if (
        box !== undefined &&
        (largest === null || box.width * box.height > largest.width * largest.height)
      ) {
        largest = box
      }
    }
    return largest
  }
}

const loadWideFaceFinder = () => {
  const loaderPath = new URL(loader, location.href)
  loaderPath.searchParams.set('task', 'wide-face-detector')
  return createFaceFinder('face-detector-wide.tflite', loaderPath)
}

const start = async ({fullPositionRange, pose, wideFaceDetection}: FaceStart) => {
  positionLimit = fullPositionRange === true ? CAMERA_POSITION_LIMIT : 1
  const primary = await createFaceFinder('face-detector.tflite')
  findFace =
    wideFaceDetection === true && !pose
      ? createWideFaceDetection(primary, loadWideFaceFinder)
      : primary
  if (pose) {
    // MediaPipe consumes the module factory; each task needs its own ES module instance.
    const poseLoader = new URL(loader, location.href)
    poseLoader.searchParams.set('task', 'face-landmarker')
    landmarker = await FaceLandmarker.createFromOptions(
      {
        wasmBinaryPath: new URL(binary, location.href).href,
        wasmLoaderPath: poseLoader.href,
      },
      {
        baseOptions: {
          delegate: 'CPU',
          modelAssetPath: new URL('/tracking-runtime/face-landmarker.task', location.href).href,
        },
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        runningMode: 'VIDEO',
      },
    )
    const bodyLoader = new URL(loader, location.href)
    bodyLoader.searchParams.set('task', 'pose-landmarker')
    body = await PoseLandmarker.createFromOptions(
      {
        wasmBinaryPath: new URL(binary, location.href).href,
        wasmLoaderPath: bodyLoader.href,
      },
      {
        baseOptions: {
          delegate: 'CPU',
          modelAssetPath: new URL('/tracking-runtime/pose-landmarker.task', location.href).href,
        },
        numPoses: 1,
        outputSegmentationMasks: false,
        runningMode: 'VIDEO',
      },
    )
  }
  postMessage({type: 'ready'})
}
const report = (cause: unknown) =>
  postMessage({
    message: cause instanceof Error ? cause.message : 'Face tracking failed',
    type: 'error',
  })

onmessage = (event: MessageEvent<FaceStart | FaceFrame>) => {
  if (event.data.type === 'start') {
    start(event.data).catch(report)
    return
  }
  const {bitmap, timestamp} = event.data
  try {
    if (findFace === null) {
      throw new Error('Face detector is not ready')
    }
    const face = findFace(bitmap, timestamp)
    const tracked = landmarker?.detectForVideo(bitmap, timestamp)
    const shoulders = body?.detectForVideo(bitmap, timestamp)
    const torso =
      shoulders === undefined
        ? undefined
        : createBodyPose({
            landmarks: shoulders.landmarks[0] ?? [],
            world: shoulders.worldLandmarks[0] ?? [],
          })
    const pose =
      tracked === undefined
        ? undefined
        : createFacePose(
            tracked.facialTransformationMatrixes[0]?.data ?? [],
            tracked.faceBlendshapes[0]?.categories ?? [],
          )
    postMessage({
      point: {
        ...(torso === undefined ? {} : {body: torso}),
        ...(face === null
          ? {detected: false, x: 0, y: 0}
          : {
              detected: true,
              ...(pose === undefined ? {} : {pose}),
              x: positionOf(face.originX + face.width / 2, bitmap.width),
              y: positionOf(face.originY + face.height / 2, bitmap.height),
            }),
      },
      type: 'point',
    })
  } catch (cause) {
    postMessage({
      message: cause instanceof Error ? cause.message : 'Face detection failed',
      type: 'error',
    })
  } finally {
    bitmap.close()
  }
}
