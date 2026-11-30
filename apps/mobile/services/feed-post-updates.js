const listeners = new Set();

/** Notify feed screens to merge a freshly updated post without a manual refresh. */
export function publishFeedPostUpdated(post) {
  if (!post?.id) return;
  listeners.forEach((listener) => {
    try {
      listener(post);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function subscribeFeedPostUpdated(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function mergeFeedPostIntoList(posts, updated) {
  if (!Array.isArray(posts) || !updated?.id) return posts;
  let changed = false;
  const next = posts.map((item) => {
    if (item.id !== updated.id) return item;
    changed = true;
    return updated;
  });
  return changed ? next : posts;
}