/**
 * EventBus.js — Strongly-typed Synchronous Event Bus for UI Plug Architecture
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

export class EventBus {
  #listeners = new Map();

  /**
   * Subscribe to an event.
   * @param {string} event
   * @param {(payload: any) => void} fn
   * @returns {() => void} Unsubscribe function
   */
  on(event, fn) {
    if (typeof event !== 'string' || event.trim().length === 0) {
      throw new TypeError('EventBus.on requires a non-empty string event name.');
    }
    if (typeof fn !== 'function') {
      throw new TypeError(`EventBus.on('${event}') requires a function listener.`);
    }
    let set = this.#listeners.get(event);
    if (!set) {
      set = new Set();
      this.#listeners.set(event, set);
    }
    set.add(fn);
    return () => this.off(event, fn);
  }

  /**
   * Unsubscribe a listener from an event.
   * @param {string} event
   * @param {(payload: any) => void} fn
   */
  off(event, fn) {
    const set = this.#listeners.get(event);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) {
      this.#listeners.delete(event);
    }
  }

  /**
   * Subscribe once to an event.
   * @param {string} event
   * @param {(payload: any) => void} fn
   * @returns {() => void} Unsubscribe function
   */
  once(event, fn) {
    if (typeof fn !== 'function') {
      throw new TypeError(`EventBus.once('${event}') requires a function listener.`);
    }
    const wrapper = (payload) => {
      this.off(event, wrapper);
      fn(payload);
    };
    return this.on(event, wrapper);
  }

  /**
   * Emit an event with structured payload.
   * @param {string} event
   * @param {object} [payload={}]
   * @returns {number} Number of listeners invoked
   */
  emit(event, payload = {}) {
    if (typeof event !== 'string' || event.trim().length === 0) {
      throw new TypeError('EventBus.emit requires a non-empty string event name.');
    }
    const set = this.#listeners.get(event);
    if (!set || set.size === 0) return 0;
    const snapshotListeners = Array.from(set);
    for (const fn of snapshotListeners) {
      fn(payload);
    }
    return snapshotListeners.length;
  }

  /**
   * Clear listeners for a specific event, or all events if omitted.
   * @param {string} [event]
   */
  clear(event) {
    if (typeof event === 'string') {
      this.#listeners.delete(event);
    } else {
      this.#listeners.clear();
    }
  }

  /**
   * Get listener count for a specific event, or total across all events if omitted.
   * @param {string} [event]
   * @returns {number}
   */
  getListenerCount(event) {
    if (typeof event === 'string') {
      const set = this.#listeners.get(event);
      return set ? set.size : 0;
    }
    let total = 0;
    for (const set of this.#listeners.values()) {
      total += set.size;
    }
    return total;
  }
}
