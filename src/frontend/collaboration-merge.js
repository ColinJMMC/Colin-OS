const COLLECTION_KEYS = Object.freeze(["elements", "resources", "variables", "activityLog"]);

export function nextCollaborationRevision(record, actorId, observedClock = 0, now = Date.now()) {
  const current = collaborationRevision(record);
  return {
    clock: Math.max(Number(now) || 0, Number(observedClock) + 1, current.clock + 1),
    actor: String(actorId || "local"),
  };
}

export function collaborationRevision(record) {
  const revision = record?._collaborationRevision;
  const explicitClock = Number(revision?.clock);
  if (Number.isSafeInteger(explicitClock) && explicitClock >= 0) {
    return { clock: explicitClock, actor: String(revision?.actor || "") };
  }
  const legacyClock = Date.parse(record?.updatedAt || "") || Date.parse(record?.createdAt || "") || 0;
  return { clock: legacyClock, actor: "" };
}

export function observeCollaborationClock(workspace, floor = 0) {
  let clock = Number(floor) || 0;
  for (const key of COLLECTION_KEYS) {
    for (const record of workspace?.[key] || []) clock = Math.max(clock, collaborationRevision(record).clock);
    for (const revision of Object.values(workspace?._collaborationTombstones?.[key] || {})) {
      clock = Math.max(clock, normalizeRevision(revision).clock);
    }
  }
  return clock;
}

export function mergeCollaborativeWorkspace(local, remote) {
  const merged = { ...structuredClone(local || {}), ...structuredClone(remote || {}) };
  merged._collaborationTombstones = mergeTombstones(local?._collaborationTombstones, remote?._collaborationTombstones);
  for (const key of COLLECTION_KEYS) {
    const tombstones = merged._collaborationTombstones[key] || {};
    merged[key] = mergeRecordCollection(local?.[key], remote?.[key])
      .filter((record) => !tombstones[record.id]
        || compareRevisionValue(collaborationRevision(record), tombstones[record.id]) > 0);
  }
  return merged;
}

export function mergeRecordCollection(localRecords = [], remoteRecords = []) {
  const localById = new Map((Array.isArray(localRecords) ? localRecords : []).filter(hasId).map((record) => [record.id, record]));
  const remoteById = new Map((Array.isArray(remoteRecords) ? remoteRecords : []).filter(hasId).map((record) => [record.id, record]));
  const ids = [...remoteById.keys(), ...localById.keys()].filter((id, index, values) => values.indexOf(id) === index);
  return ids.map((id) => {
    const local = localById.get(id);
    const remote = remoteById.get(id);
    if (!local) return structuredClone(remote);
    if (!remote) return structuredClone(local);
    return structuredClone(compareRecordRevision(local, remote) >= 0 ? local : remote);
  });
}

export function compareRecordRevision(left, right) {
  return compareRevisionValue(collaborationRevision(left), collaborationRevision(right));
}

export function compareRevisionValue(left, right) {
  const leftRevision = normalizeRevision(left);
  const rightRevision = normalizeRevision(right);
  if (leftRevision.clock !== rightRevision.clock) return leftRevision.clock - rightRevision.clock;
  return leftRevision.actor.localeCompare(rightRevision.actor);
}

function mergeTombstones(local = {}, remote = {}) {
  const merged = {};
  for (const key of COLLECTION_KEYS) {
    merged[key] = {};
    const localValues = local?.[key] || {};
    const remoteValues = remote?.[key] || {};
    for (const id of new Set([...Object.keys(localValues), ...Object.keys(remoteValues)])) {
      const localRevision = localValues[id];
      const remoteRevision = remoteValues[id];
      merged[key][id] = compareRevisionValue(localRevision, remoteRevision) >= 0 ? localRevision : remoteRevision;
    }
  }
  return merged;
}

function normalizeRevision(value) {
  const clock = Number(value?.clock);
  return {
    clock: Number.isSafeInteger(clock) && clock >= 0 ? clock : 0,
    actor: String(value?.actor || ""),
  };
}

function hasId(record) {
  return record && typeof record === "object" && typeof record.id === "string" && record.id.length > 0;
}
