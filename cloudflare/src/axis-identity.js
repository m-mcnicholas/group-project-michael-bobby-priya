// Exact snapshots bridge regenerated UIDs. A unique class/title/type/deadline
// match can also bridge a description revision. Slots preserve feed multiplicity.
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function resolveAxisIdentities({ feed, existingItems, existingClasses, existingKeys }) {
  const byId = new Map(existingItems.map(row => [row.id, row]));
  const byUid = new Map(existingItems.map(row => [row.axis_uid, row]));
  const classes = new Map(existingClasses.map(row => [row.id, row.axis_key]));
  const hashes = new Map();
  async function fingerprint(prefix, fields) {
    const text = JSON.stringify(fields);
    if (!hashes.has(text)) hashes.set(text, digest(text));
    return prefix + ":" + await hashes.get(text);
  }
  const fields = item => [item.classKey ?? null, item.title, item.type, item.dueDate, item.dueTime ?? null];
  const snapshot = item => fingerprint("snapshot", [...fields(item), item.notes || ""]);
  const revision = item => item.classKey ? fingerprint("revision", fields(item)) : null;
  const keys = new Map(existingKeys.filter(row => row.identity_key !== null).map(row => [row.identity_key, row.item_id]));
  const archivedUids = new Map(existingKeys.filter(row => row.archived_uid != null).map(row => [row.archived_uid, row.item_id]));
  const recordedIds = new Set(keys.values());
  const links = new Map();
  const slots = new Map();
  function addSlot(base, key, id) {
    if (!slots.has(base)) slots.set(base, []);
    slots.get(base).push({ key, id });
  }
  for (const [key, id] of keys) {
    if (/^(snapshot|revision):/.test(key) && byId.has(id)) addSlot(key.slice(0, key.lastIndexOf(":")), key, id);
  }
  function allocate(base, id) {
    const available = slots.get(base) || [];
    const old = available.find(slot => slot.id === id);
    if (old) return old.key;
    let index = 0;
    while (keys.has(`${base}:${index}`)) index += 1;
    const key = `${base}:${index}`;
    keys.set(key, id);
    addSlot(base, key, id);
    return key;
  }
  // Upgrade legacy rows conservatively from their current exact values. Only
  // selected matches need new keys: a large old duplicate backlog must not cause
  // thousands of database writes. Completed/deleted rows prevent resurrection.
  const legacy = new Map(), legacySnapshots = new Map(), revisionRows = new Map(), sourceRevisions = new Map();
  function recordRevision(base, id) {
    if (!revisionRows.has(base)) revisionRows.set(base, new Set());
    revisionRows.get(base).add(id);
    if (!sourceRevisions.has(id)) sourceRevisions.set(id, new Set());
    sourceRevisions.get(id).add(base);
  }
  for (const [base, members] of slots) {
    if (base.startsWith("revision:")) for (const { id } of members) recordRevision(base, id);
  }
  for (const row of [...existingItems].sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || a.id.localeCompare(b.id))) {
    const source = { classKey: classes.get(row.class_id) ?? null, title: row.title, type: row.type, dueDate: row.due_date, dueTime: row.due_time, notes: row.notes };
    if (!sourceRevisions.has(row.id)) {
      const revisionKey = await revision(source);
      if (revisionKey) recordRevision(revisionKey, row.id);
    }
    if (recordedIds.has(row.id)) continue;
    const base = await snapshot(source);
    legacySnapshots.set(row.id, base);
    if (!legacy.has(base)) legacy.set(base, []);
    legacy.get(base).push(row);
  }
  const entries = await Promise.all(feed.items.map(async item => {
    const [base, revisionBase, uid] = await Promise.all([snapshot(item), revision(item), digest(item.axisUid)]);
    const uidKey = "uid:" + uid;
    return { item, base, revisionBase, uidKey, candidate: byId.get(keys.get(uidKey)) || byId.get(archivedUids.get(item.axisUid)) || byUid.get(item.axisUid) };
  }));
  // Reserve all UID and exact matches before using the weaker description match.
  const claimed = new Set(entries.filter(entry => entry.candidate).map(entry => entry.candidate.id));
  for (const entry of entries) {
    if (entry.candidate) continue;
    const slot = (slots.get(entry.base) || []).find(({ id }) => !claimed.has(id));
    entry.candidate = byId.get(slot?.id) || (legacy.get(entry.base) || []).find(row => !claimed.has(row.id));
    if (entry.candidate) claimed.add(entry.candidate.id);
  }
  const revisionCounts = new Map();
  for (const { revisionBase } of entries) if (revisionBase) revisionCounts.set(revisionBase, (revisionCounts.get(revisionBase) || 0) + 1);
  function revisionOwner(members) {
    if (!members?.size) return null;
    if (members.size === 1) return members.values().next().value;
    // Older imports can leave an unkeyed copy marked missing. A source snapshot
    // shared with the sole active, keyed row is evidence for reusing that row.
    const active = [...members].filter(id => !byId.get(id).axis_missing);
    if (active.length !== 1 || !recordedIds.has(active[0])) return null;
    const [owner] = active;
    for (const id of members) {
      if (id === owner) continue;
      const snapshot = legacySnapshots.get(id);
      if (!snapshot || !(slots.get(snapshot) || []).some(slot => slot.id === owner)) return null;
    }
    return owner;
  }
  const emitted = new Set(), items = [], insertKeys = new Map();
  for (const { item, base, revisionBase, uidKey, candidate: exact } of entries) {
    const prior = revisionRows.get(revisionBase);
    const uniqueInFeed = revisionCounts.get(revisionBase) === 1;
    const previousId = uniqueInFeed ? revisionOwner(prior) : null;
    const previous = byId.get(previousId);
    const singleton = uniqueInFeed && (previous
      ? sourceRevisions.get(previousId).size === 1 && (!exact || exact.id === previousId)
      : !prior?.size);
    const candidate = exact || (singleton && !claimed.has(previousId) ? previous : null);
    const id = candidate?.id || "new:" + item.axisUid;
    claimed.add(id);
    const snapshotKey = allocate(base, id);
    const revisionKey = revisionBase ? allocate(revisionBase, id) : null;
    const singletonKey = singleton ? revisionKey : null;
    const axisUid = candidate?.axis_uid || item.axisUid;
    for (const identityKey of [snapshotKey, uidKey, revisionKey].filter(Boolean)) {
      links.set(identityKey, { identity_key: identityKey, axis_uid: axisUid, snapshot_key: snapshotKey, uid_key: uidKey, singleton_key: singletonKey });
    }
    if (emitted.has(id)) continue;
    emitted.add(id);
    items.push({ ...item, axisUid });
    insertKeys.set(axisUid, { snapshot_key: snapshotKey, uid_key: uidKey, singleton_key: singletonKey });
  }
  return { feed: { ...feed, items }, links: [...links.values()], insertKeys };
}
