/** Takes the photos for the gallery: the player from behind and the sight before them, out of the game's own picture. */
import type { PerspectiveCamera, Vector3 } from 'three';
import { CameraRig, type Surroundings } from './camera';
import { yawFromDirection } from './math';
import { framing } from './sightseeing';

const WIDTH = 480;
const HEIGHT = 320;
/** m behind the player, and the least that will do: from any closer there is little but the player in the picture. */
const BEHIND = 3.4;
const CLOSEST = 2;

export class PhotoCamera {
  /** Finds its place behind the player as the view's does, clear of walls and ceilings. */
  private readonly rig = new CameraRig();

  /** `draw` draws the city into the canvas `view` from a camera. */
  constructor(
    private readonly view: HTMLCanvasElement,
    private readonly draw: (camera: PerspectiveCamera) => void,
  ) {
    this.rig.distance = BEHIND;
  }

  /**
   * What was in the view has to be drawn again after. Null if there is no room for the camera behind the player; the photo is null
   * if the browser makes none.
   */
  take(player: Vector3, hop: number, around: Surroundings, sight: { x: number; z: number; height: number }): Promise<Blob | null> | null {
    const { rig, view } = this;
    const [dx, dz] = [sight.x - player.x, sight.z - player.z];
    rig.yaw = yawFromDirection(dx, dz);
    rig.snap();
    rig.update(0, player, hop, around);
    if (Math.hypot(rig.camera.position.x - player.x, rig.camera.position.z - player.z) < CLOSEST) return null;
    const { pitch, fov } = framing(Math.hypot(dx, dz), sight.height);
    const { camera } = rig;
    camera.rotation.x = pitch;
    // the photo is the middle of the view, which shows more above and below it if it is higher, and beside it if wider
    const width = Math.min(view.width, (view.height * WIDTH) / HEIGHT);
    const height = (width * HEIGHT) / WIDTH;
    camera.aspect = view.width / view.height;
    camera.fov = (Math.atan((Math.tan(fov / 2) * view.height) / height) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    this.draw(camera);

    const photo = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
    photo.getContext('2d')!.drawImage(view, (view.width - width) / 2, (view.height - height) / 2, width, height, 0, 0, WIDTH, HEIGHT);
    return new Promise((resolve) => photo.toBlob(resolve, 'image/jpeg', 0.85));
  }
}
