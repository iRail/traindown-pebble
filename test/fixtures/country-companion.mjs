// Bundle the production phone runtime, planner adapter and watch transport together.
// Each run selects a timetable explicitly; the production app still defaults to Belgium.
import '../../src/pkjs/phone-runtime.js';
import { createPlanner } from '@irail/planner';
import { createPhonePlanner } from '../../src/pkjs/planner.mjs';
import { createTransport } from '../../src/pkjs/transport.js';

globalThis.runCountryCompanion = async ({ dataUrl, route, at }) => {
  let raw, statuses, request;
  const previews = [], messages = [], values = new Map();
  const query = createPhonePlanner({ dataUrl, now: () => at, makePlanner: options => {
    const planner = createPlanner(options);
    const connections = planner.connections.bind(planner);
    const refresh = planner.refreshRealtime.bind(planner);
    planner.connections = async input => { raw = await connections(input); return raw; };
    planner.refreshRealtime = async options => {
      const result = await refresh(options);
      statuses = await planner.getRealtimeStatus();
      return result;
    };
    return planner;
  } });
  const transport = createTransport({
    storage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    send: (message, ok) => { messages.push(message); ok(); },
    request: (route, done, preview) => {
      request = query(route, board => { previews.push(board); return preview(board); }).then(board => {
        done(null, board);
        return board;
      }, error => { done(error); throw error; });
    }
  });
  transport.configure(route);
  transport.refresh(false);
  let board;
  try { board = await request; }
  catch (error) { return { error: error.message, previews, messages, statuses: statuses ?? [] }; }
  const start = messages.filter(message => message.Kind === 1).at(-1);
  transport.details(start.Token, 0);
  return {
    board, previews, messages, statuses,
    raw: raw.slice(0, 6).map(connection => ({
      departure: connection.departure.toISOString(), arrival: connection.arrival.toISOString(),
      departureDelay: connection.departureDelay, arrivalDelay: connection.arrivalDelay,
      from: connection.legs.find(leg => leg.type === 'ride').from.station.name,
      to: connection.legs.filter(leg => leg.type === 'ride').at(-1).to.station.name,
    }))
  };
};
