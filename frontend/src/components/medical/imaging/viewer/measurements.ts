import {
  eventTarget,
  getEnabledElementByViewportId,
  utilities,
  type Types,
} from '@cornerstonejs/core';
import {
  annotation,
  AngleTool,
  LengthTool,
  RectangleROITool,
  Enums,
  utilities as toolUtilities,
  type Types as ToolTypes,
} from '@cornerstonejs/tools';

const tools = {
  Length: LengthTool,
  Angle: AngleTool,
  RectangleROI: RectangleROITool,
};
interface Measurement {
  imageIndex: number;
  tool: keyof typeof tools;
  points: Types.Point3[];
}
export interface Snapshot {
  revision: number;
  measurements: Measurement[];
}
export interface SaveState {
  status:
    | 'loading'
    | 'loaded'
    | 'saving'
    | 'saved'
    | 'loadError'
    | 'saveError'
    | 'conflict';
  frames: number[];
  count: number;
}
export interface MeasurementStore {
  read: (signal: AbortSignal) => Promise<Snapshot>;
  write: (snapshot: Snapshot) => Promise<Snapshot>;
  report: (state: SaveState) => void;
}

// Cornerstone mutates handles during a drag. Keep immutable copies for in-flight requests.
const copy = (points: Types.Point3[]): Types.Point3[] =>
  points.map(([x, y, z]) => [x, y, z]);

export function connectMeasurements(
  store: MeasurementStore,
  ids: string[],
  viewportId: string
) {
  const controller = new AbortController();
  const records = new Map<string, Measurement>();
  const restored = new Set<number>();
  let revision = -1;
  let current = -1;
  let dirty = false;
  let writing = false;
  let conflict = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const report = (status: SaveState['status']) => {
    if (!controller.signal.aborted)
      store.report({
        status,
        count: records.size,
        frames: [...new Set([...records.values()].map(m => m.imageIndex))].sort(
          (a, b) => a - b
        ),
      });
  };

  // Hydrate only when the image plane is known, including for multi-frame instances.
  function show(index: number) {
    current = index;
    if (revision < 0 || !ids[index] || restored.has(index)) return;
    const viewport = getEnabledElementByViewportId(viewportId)?.viewport;
    if (!viewport) return;
    restored.add(index);
    let added = false;
    records.forEach(({ tool, imageIndex, points }, annotationUID) => {
      if (imageIndex !== index) return;
      // Use the same stats cache and draggable text box defaults as a new drawing.
      const item = tools[tool].createAnnotationForViewport(viewport, {
        annotationUID,
        highlighted: false,
        metadata: { referencedImageId: ids[index] },
        data: { handles: { points: copy(points) } },
      });
      annotation.state.addAnnotation(item, viewport.element);
      added = true;
    });
    if (added)
      toolUtilities.triggerAnnotationRenderForViewportIds([viewportId]);
  }

  async function save() {
    if (writing || !dirty || conflict) return;
    writing = true;
    dirty = false;
    report('saving');
    try {
      const result = await store.write({
        revision,
        measurements: [...records.values()],
      });
      revision = result.revision;
    } catch (error) {
      writing = false;
      dirty = true;
      conflict = (error as { status?: number })?.status === 409;
      report(conflict ? 'conflict' : 'saveError');
      return;
    }
    writing = false;
    if (dirty) void save();
    else report('saved');
  }

  function changed(dragging = false) {
    dirty = true;
    clearTimeout(timer);
    if (conflict) return;
    report('saving');
    if (dragging) timer = setTimeout(save, 350);
    else void save();
  }

  const events = Enums.Events;
  function handle(event: Event) {
    const { annotation: item, changeType } = (
      event as CustomEvent<{
        annotation: ToolTypes.Annotation;
        changeType?: string;
      }>
    ).detail;
    const uid = item?.annotationUID;
    if (!uid || revision < 0) return;
    if (event.type === events.ANNOTATION_REMOVED) {
      if (records.delete(uid)) changed(true);
      return;
    }
    const moving = event.type === events.ANNOTATION_MODIFIED;
    // Ignore intermediate points of a new drawing, and recalculated statistics.
    if (
      moving &&
      (!records.has(uid) || changeType !== Enums.ChangeTypes.HandlesUpdated)
    )
      return;
    const tool = item.metadata?.toolName as Measurement['tool'];
    const points = item.data.handles?.points;
    const imageIndex = ids.indexOf(item.metadata?.referencedImageId ?? '');
    if (
      imageIndex < 0 ||
      !Object.prototype.hasOwnProperty.call(tools, tool) ||
      !points ||
      points.length !== { Length: 2, Angle: 3, RectangleROI: 4 }[tool]
    )
      return;
    records.set(uid, { imageIndex, tool, points: copy(points) });
    changed(moving);
  }
  const names = [
    events.ANNOTATION_COMPLETED,
    events.ANNOTATION_MODIFIED,
    events.ANNOTATION_REMOVED,
  ];
  names.forEach(name => eventTarget.addEventListener(name, handle));
  async function load() {
    report('loading');
    try {
      const data = await store.read(controller.signal);
      if (controller.signal.aborted) return;
      data.measurements.forEach(item => records.set(utilities.uuidv4(), item));
      revision = data.revision;
      show(current);
      report('loaded');
    } catch {
      report('loadError');
    }
  }
  void load();
  return {
    show,
    retry: () => (revision < 0 ? load() : save()),
    clear: () => {
      if (records.size) {
        records.clear();
        changed();
      }
    },
    dispose() {
      controller.abort();
      names.forEach(name => eventTarget.removeEventListener(name, handle));
      clearTimeout(timer);
      if (dirty && !conflict) void save();
      records.forEach((_, uid) => annotation.state.removeAnnotation(uid));
    },
  };
}
