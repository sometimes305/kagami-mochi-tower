(() => {
  "use strict";

  const { Bodies, Body, Composite, Engine } = window.Matter;
  const outline = [
    [-0.27, -0.46], [0.27, -0.46], [0.41, -0.34], [0.48, -0.16], [0.49, 0],
    [0.48, 0.16], [0.41, 0.34], [0.27, 0.46], [-0.27, 0.46], [-0.41, 0.34],
    [-0.48, 0.16], [-0.49, 0], [-0.48, -0.16], [-0.41, -0.34]
  ];

  class TowerPhysics {
    constructor(worldWidth, platformWidth) {
      this.worldWidth = worldWidth;
      this.engine = Engine.create({ gravity: { x: 0, y: 1.32 }, positionIterations: 10, velocityIterations: 8 });
      this.platform = Bodies.rectangle(worldWidth / 2, 7, platformWidth, 14, { isStatic: true });
      this.pieces = new Map();
      Composite.add(this.engine.world, this.platform);
    }

    release(x, y, width, height) {
      const vertices = outline.map(([vx, vy]) => ({ x: vx * width, y: vy * height }));
      const body = Bodies.fromVertices(x, y, [vertices], {
        friction: 0.55,
        frictionStatic: 0.82,
        frictionAir: 0.007,
        restitution: 0.055,
        slop: 0.04
      });
      const piece = { body, width, height };
      this.pieces.set(body.id, piece);
      Body.setVelocity(body, { x: 0, y: 1.25 });
      Composite.add(this.engine.world, body);
      return piece;
    }

    step(delta) {
      Engine.update(this.engine, delta);
      for (const [id, { body }] of this.pieces) {
        const { x, y } = body.position;
        if (y > 190 || x < -160 || x > this.worldWidth + 160) {
          Composite.remove(this.engine.world, body);
          this.pieces.delete(id);
        }
      }
    }

    activeContacts() {
      return this.engine.pairs.list.filter(({ isActive, bodyA, bodyB }) => isActive &&
        (bodyA === this.platform || this.pieces.has(bodyA.id)) &&
        (bodyB === this.platform || this.pieces.has(bodyB.id)));
    }

    standingTower(contacts) {
      const supportsById = new Map();
      for (const { bodyA, bodyB, collision } of contacts) {
        if (Math.abs(collision.normal.y) < 0.46) continue;
        const aIsHigher = bodyA.position.y < bodyB.position.y;
        const higher = aIsHigher ? bodyA : bodyB;
        const lower = aIsHigher ? bodyB : bodyA;
        const upperPiece = this.pieces.get(higher.id);
        if (!upperPiece || lower.position.y - higher.position.y < upperPiece.height * 0.32) continue;
        const supports = supportsById.get(higher.id) || [];
        supports.push(lower.id);
        supportsById.set(higher.id, supports);
      }

      const chains = new Map([[this.platform.id, []]]);
      let tallest = [];
      // Process the supports before the pieces that rest on them.
      const byHeight = [...this.pieces.values()].sort((a, b) => b.body.position.y - a.body.position.y);
      for (const piece of byHeight) {
        let supportChain;
        for (const supportId of supportsById.get(piece.body.id) || []) {
          const chain = chains.get(supportId);
          if (chain && (!supportChain || chain.length > supportChain.length)) supportChain = chain;
        }
        if (!supportChain) continue;
        const chain = [...supportChain, piece];
        chains.set(piece.body.id, chain);
        if (chain.length > tallest.length) tallest = chain;
      }

      return { tallest, chains };
    }
  }

  window.KagamiTowerPhysics = TowerPhysics;
})();
