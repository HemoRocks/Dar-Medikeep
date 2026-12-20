import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectMeasurements, type Snapshot } from '../measurements';

const { bus, add, remove } = vi.hoisted(() => ({
  bus: new EventTarget(),
  add: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@cornerstonejs/core', () => ({
  eventTarget: bus,
  utilities: { uuidv4: () => crypto.randomUUID() },
  getEnabledElementByViewportId: () => ({
    viewport: { element: document.body },
  }),
}));
vi.mock('@cornerstonejs/tools', () => {
  const tool = {
    createAnnotationForViewport: (_: unknown, options: unknown) => options,
  };
  return {
    LengthTool: tool,
    AngleTool: tool,
    RectangleROITool: tool,
    annotation: { state: { addAnnotation: add, removeAnnotation: remove } },
    utilities: { triggerAnnotationRenderForViewportIds: vi.fn() },
    Enums: {
      Events: {
        ANNOTATION_COMPLETED: 'done',
        ANNOTATION_MODIFIED: 'edit',
        ANNOTATION_REMOVED: 'remove',
      },
      ChangeTypes: { HandlesUpdated: 'handles' },
    },
  };
});

const record: Snapshot['measurements'][number] = {
  tool: 'Length',
  imageIndex: 1,
  points: [
    [1, 2, 3],
    [4, 5, 6],
  ],
};
function draw(uid: string, type = 'done', changeType = 'handles') {
  bus.dispatchEvent(
    new CustomEvent(type, {
      detail: {
        changeType,
        annotation: {
          annotationUID: uid,
          metadata: { toolName: 'Length', referencedImageId: 'second' },
          data: { handles: { points: record.points } },
        },
      },
    })
  );
}
let connection: ReturnType<typeof connectMeasurements>;
async function setup(measurements: Snapshot['measurements'] = []) {
  const report = vi.fn();
  const write = vi.fn(async (data: Snapshot) => ({
    ...data,
    revision: data.revision + 1,
  }));
  connection = connectMeasurements(
    { read: async () => ({ measurements, revision: 4 }), write, report },
    ['first', 'second'],
    'view'
  );
  connection.show(0);
  await Promise.resolve();
  return { report, write };
}
afterEach(() => {
  connection.dispose();
  vi.useRealTimers();
  vi.clearAllMocks();
});
describe('saved measurements', () => {
  it('restores once on the right frame without saving again on exit', async () => {
    const { write } = await setup([record]);
    expect(add).not.toHaveBeenCalled();
    connection.show(1);
    connection.show(0);
    connection.show(1);
    expect(add).toHaveBeenCalledTimes(1);
    const item = add.mock.calls[0][0];
    expect(item.metadata.referencedImageId).toBe('second');
    expect(item.data.handles.points).toEqual(record.points);
    draw(item.annotationUID, 'edit', 'stats');
    connection.dispose();
    expect(write).not.toHaveBeenCalled();
  });
  it('ignores unfinished drawings and serializes edits behind the first save', async () => {
    const { write } = await setup();
    draw('a', 'edit');
    expect(write).not.toHaveBeenCalled();
    draw('a');
    draw('b');
    expect(write).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(write).toHaveBeenLastCalledWith({
      revision: 5,
      measurements: [record, record],
    });
  });
  it('persists selected deletion and clears unvisited frames', async () => {
    vi.useFakeTimers();
    const { write } = await setup([record]);
    draw('a');
    await Promise.resolve();
    draw('a', 'remove');
    await vi.advanceTimersByTimeAsync(400);
    expect(write).toHaveBeenLastCalledWith({
      revision: 5,
      measurements: [record],
    });
    connection.clear();
    expect(write).toHaveBeenLastCalledWith({ revision: 6, measurements: [] });
  });
  it('does not overwrite a newer revision after a conflict', async () => {
    const { write, report } = await setup();
    write.mockRejectedValueOnce({ status: 409 });
    draw('a');
    await Promise.resolve();
    await connection.retry();
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'conflict' })
    );
    expect(write).toHaveBeenCalledTimes(1);
  });
  it('retries a failed save with the same revision', async () => {
    const { write, report } = await setup();
    write.mockRejectedValueOnce({ status: 503 });
    draw('a');
    await Promise.resolve();
    await connection.retry();
    expect(write).toHaveBeenLastCalledWith({
      revision: 4,
      measurements: [record],
    });
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'saved' })
    );
  });
});
