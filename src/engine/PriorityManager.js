/** Explicit priority-window and LIFO stack subsystem. */
export class StackResolverRegistry {
  constructor() { this.handlers = new Map(); }
  register(kind, handler) {
    if (typeof kind !== "string" || !kind.trim() || typeof handler !== "function") throw new TypeError("Registrazione resolver pila non valida.");
    if (this.handlers.has(kind)) throw new Error(`Resolver pila già registrato: ${kind}`);
    this.handlers.set(kind, handler); return this;
  }
  has(kind) { return this.handlers.has(kind); }
  resolve(item, context) {
    const handler = this.handlers.get(item.kind);
    if (!handler) throw new Error(`Nessun resolver per l'oggetto in pila: ${item.kind}`);
    const result = handler(item, context);
    if (result && typeof result.then === "function") throw new TypeError("I resolver della pila devono essere sincroni.");
    return result ?? [];
  }
}
export class PriorityManager {
  constructor(gameState, { resolverRegistry = new StackResolverRegistry() } = {}) {
    this.state = gameState; this.registry = resolverRegistry;
    this.state.priority ??= { open:false, window:null, playerId:null, consecutivePasses:0, stack:[], nextStackId:1 };
  }
  openWindow(window, firstPlayerId = this.state.turn.activePlayerId) {
    if (this.state.priority.open) throw new Error("Esiste già una finestra di priorità aperta.");
    if (!this.state.getPlayer(firstPlayerId)) throw new Error("Giocatore iniziale della priorità non valido.");
    Object.assign(this.state.priority, { open:true, window, playerId:firstPlayerId, consecutivePasses:0 });
    return this.snapshot();
  }
  addToStack(playerId, kind, payload = {}) {
    const p=this.#requirePriority(playerId);
    if (!this.registry.has(kind)) throw new Error(`Tipo di oggetto non registrato: ${kind}`);
    const item={ id:`stack-${p.nextStackId++}`, controllerId:playerId, kind, payload:structuredClone(payload) };
    p.stack.push(item); p.consecutivePasses=0; p.playerId=this.state.getOpponent(playerId).id; return item;
  }
  pass(playerId) {
    const p=this.#requirePriority(playerId); p.consecutivePasses++;
    if (p.consecutivePasses<2) { p.playerId=this.state.getOpponent(playerId).id; return {status:"priority_passed",passedBy:playerId,nextPlayerId:p.playerId,resolved:[]}; }
    if (p.stack.length) {
      const before=this.state.snapshot();
      const item=p.stack.pop();
      try {
        const events=this.registry.resolve(item,{state:this.state,item}) ?? [];
        p.consecutivePasses=0; p.playerId=item.controllerId;
        return {status:"stack_item_resolved",item,nextPlayerId:p.playerId,resolved:events};
      } catch(error) {
        // Annulla gli effetti parziali del resolver, poi rimuove l'oggetto difettoso dalla pila:
        // lasciarlo lì farebbe fallire ogni passaggio successivo e bloccherebbe la partita.
        this.state.restore(before);
        const restored=this.state.priority;
        restored.stack=restored.stack.filter(entry=>entry.id!==item.id);
        Object.assign(restored,{consecutivePasses:0,playerId:item.controllerId});
        this.state.addLog({type:"stack_item_failed",stackItemId:item.id,kind:item.kind,playerId:item.controllerId,reason:error?.message??String(error)});
        throw error;
      }
    }
    const window=p.window; Object.assign(p,{open:false,window:null,playerId:null,consecutivePasses:0});
    return {status:"priority_window_closed",window,nextPlayerId:null,resolved:[]};
  }
  getLegalActions(playerId) { return this.state.priority?.open && this.state.priority.playerId===playerId ? [{id:"pass_priority",type:"pass_priority",playerId,label:"Passa priorità"}] : []; }
  snapshot() { return structuredClone(this.state.priority); }
  #requirePriority(playerId) { const p=this.state.priority; if(!p?.open || p.playerId!==playerId) throw new Error("Il giocatore non ha la priorità."); return p; }
}
