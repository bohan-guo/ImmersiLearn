import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D from 'react-force-graph-3d';
import { forceCollide } from 'd3-force-3d';
import * as THREE from 'three';
import { GraphData, GraphLink, GraphNode, HandGesture } from '../services/types';

interface Graph3DProps {
  data: GraphData;
  width: number;
  height: number;
  onNodeClick: (node: GraphNode) => void;
  onNodeHover?: (node: GraphNode | null) => void;
  onLinkClick?: (link: GraphLink) => void;
  gestureRef: React.MutableRefObject<HandGesture | null>;
}

const endpointId = (endpoint: string | GraphNode) => (typeof endpoint === 'string' ? endpoint : endpoint.id);

const Graph3D: React.FC<Graph3DProps> = ({
  data,
  width,
  height,
  onNodeClick,
  onNodeHover,
  onLinkClick,
  gestureRef
}) => {
  const fgRef = useRef<any>(null);
  const [mounted, setMounted] = useState(false);
  const cameraInitialized = useRef(false);
  const previousTopologyKey = useRef('');
  const prevPointer = useRef<{ x: number; y: number } | null>(null);
  const wasPinching = useRef(false);
  const zoomStabilityFrames = useRef(0);
  const raycaster = useRef(new THREE.Raycaster());

  const topologyKey = useMemo(
    () =>
      [
        data.nodes.map((node) => node.id).sort().join('|'),
        data.links
          .map((link) => `${endpointId(link.source)}>${endpointId(link.target)}:${link.relation}`)
          .sort()
          .join('|')
      ].join('::'),
    [data.nodes, data.links]
  );

  useEffect(() => {
    if (raycaster.current.params?.Points) {
      raycaster.current.params.Points.threshold = 15;
    }
    setMounted(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!fgRef.current) return;
      const graph = fgRef.current;

      const controls = graph.controls ? graph.controls() : null;
      if (controls) {
        controls.maxDistance = 20000;
        controls.zoomSpeed = 1.2;
        controls.enableDamping = true;
        controls.dampingFactor = 0.2;
        controls.mouseButtons = {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN
        };
      }

      const linkForce = graph.d3Force('link');
      if (linkForce) {
        linkForce.distance((link: any) => {
          if (link.layer === 'epistemic') return 135;
          if (link.layer === 'interaction') return 155;
          return 230;
        }).strength(0.22);
      }
      graph.d3Force('charge')?.strength(-680);
      graph.d3Force('center')?.strength(0.035);
      graph.d3Force('collision', forceCollide((node: any) => Math.max(36, (node?.val || 20) * 1.55)).iterations(3));

      if (graph.d3AlphaDecay) graph.d3AlphaDecay(0.06);
      if (graph.d3VelocityDecay) graph.d3VelocityDecay(0.48);

      if (!cameraInitialized.current && data.nodes.length > 0) {
        let avgX = 0;
        let avgY = 0;
        let avgZ = 0;
        let count = 0;

        data.nodes.forEach((node: any) => {
          if (typeof node.x === 'number' && Number.isFinite(node.x)) {
            avgX += node.x;
            avgY += node.y || 0;
            avgZ += node.z || 0;
            count += 1;
          }
        });

        if (count > 0) {
          avgX /= count;
          avgY /= count;
          avgZ /= count;
          graph.cameraPosition({ x: avgX, y: avgY, z: avgZ + 1800 }, { x: avgX, y: avgY, z: avgZ }, 1000);
        } else {
          graph.cameraPosition({ x: 0, y: 0, z: 1800 }, { x: 0, y: 0, z: 0 }, 1000);
        }
        cameraInitialized.current = true;
      }

      if (previousTopologyKey.current !== topologyKey) {
        previousTopologyKey.current = topologyKey;
        if (graph.d3ReheatSimulation) graph.d3ReheatSimulation();
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [topologyKey, mounted, data.nodes]);

  const interactionLoop = useCallback(() => {
    if (!fgRef.current || !gestureRef.current) {
      prevPointer.current = null;
      wasPinching.current = false;
      zoomStabilityFrames.current = 0;
      requestAnimationFrame(interactionLoop);
      return;
    }

    const gesture = gestureRef.current;
    const graph = fgRef.current;

    if (gesture.isPinching) {
      zoomStabilityFrames.current = 0;
      if (onNodeHover) onNodeHover(null);

      if (!prevPointer.current) {
        prevPointer.current = { x: gesture.pointer.x, y: gesture.pointer.y };
      } else {
        let deltaX = gesture.pointer.x - prevPointer.current.x;
        let deltaY = gesture.pointer.y - prevPointer.current.y;

        if (Number.isNaN(deltaX)) deltaX = 0;
        if (Number.isNaN(deltaY)) deltaY = 0;
        if (Math.abs(deltaX) < 0.0005) deltaX = 0;
        if (Math.abs(deltaY) < 0.0005) deltaY = 0;

        const maxSpeed = 0.25;
        deltaX = Math.max(Math.min(deltaX, maxSpeed), -maxSpeed);
        deltaY = Math.max(Math.min(deltaY, maxSpeed), -maxSpeed);

        const currentPos = graph.cameraPosition();
        if (currentPos && Number.isFinite(currentPos.x)) {
          const vec = new THREE.Vector3(currentPos.x, currentPos.y, currentPos.z);
          const spherical = new THREE.Spherical();
          spherical.setFromVector3(vec);
          spherical.theta += deltaX * 12;
          spherical.phi -= deltaY * 12;
          spherical.phi = Math.max(0.01, Math.min(Math.PI - 0.01, spherical.phi));
          if (spherical.radius < 100) spherical.radius = 100;
          vec.setFromSpherical(spherical);

          if (Number.isFinite(vec.x) && Number.isFinite(vec.y) && Number.isFinite(vec.z)) {
            graph.cameraPosition({ x: vec.x, y: vec.y, z: vec.z }, { x: 0, y: 0, z: 0 }, 0);
          }
        }
        prevPointer.current = { x: gesture.pointer.x, y: gesture.pointer.y };
      }
      wasPinching.current = true;
    } else if (gesture.gestureMode === 'zoom') {
      if (onNodeHover) onNodeHover(null);
      wasPinching.current = false;
      zoomStabilityFrames.current += 1;

      if (zoomStabilityFrames.current > 5) {
        if (!prevPointer.current) {
          prevPointer.current = { x: gesture.pointer.x, y: gesture.pointer.y };
        } else {
          const deltaY = gesture.pointer.y - prevPointer.current.y;
          const currentPos = graph.cameraPosition();

          if (currentPos && Number.isFinite(currentPos.z)) {
            const newZ = Math.max(200, Math.min(currentPos.z + deltaY * 6000, 20000));
            if (Number.isFinite(newZ)) {
              graph.cameraPosition({ z: newZ }, { x: 0, y: 0, z: 0 }, 0);
            }
          }
          prevPointer.current = { x: gesture.pointer.x, y: gesture.pointer.y };
        }
      }
    } else {
      zoomStabilityFrames.current = 0;
      prevPointer.current = null;

      const camera = graph.camera();
      const scene = graph.scene();
      const ndcX = gesture.pointer.x * 2 - 1;
      const ndcY = -(gesture.pointer.y * 2) + 1;

      raycaster.current.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
      const intersects = raycaster.current.intersectObjects(scene.children, true);

      let foundNode: GraphNode | null = null;
      for (const intersect of intersects) {
        let obj: any = intersect.object;
        while (obj) {
          if (obj.__data && typeof obj.__data.id === 'string' && typeof obj.__data.label === 'string') {
            foundNode = obj.__data as GraphNode;
            break;
          }
          obj = obj.parent;
          if (obj === scene) break;
        }
        if (foundNode) break;
      }

      if (onNodeHover) onNodeHover(foundNode);

      if (!gesture.isPinching && wasPinching.current) {
        if (foundNode) {
          onNodeClick(foundNode);
          const nodeX = (foundNode as any).x || 0;
          const nodeY = (foundNode as any).y || 0;
          const nodeZ = (foundNode as any).z || 0;
          const distRatio = 1 + 600 / (Math.hypot(nodeX, nodeY, nodeZ) || 1);
          graph.cameraPosition(
            { x: nodeX * distRatio, y: nodeY * distRatio, z: nodeZ * distRatio },
            foundNode,
            1600
          );
        }
        wasPinching.current = false;
      }
    }

    requestAnimationFrame(interactionLoop);
  }, [gestureRef, onNodeClick, onNodeHover]);

  useEffect(() => {
    const frame = requestAnimationFrame(interactionLoop);
    return () => cancelAnimationFrame(frame);
  }, [interactionLoop]);

  const stringToColor = (str: string = '') => {
    if (!str) return '#ffffff';
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return `hsl(${Math.abs(hash % 360)}, 90%, 60%)`;
  };

  const layerColor = (node: GraphNode) => {
    if (node.stale) return '#f59e0b';
    if (node.layer === 'epistemic') return '#f59e0b';
    if (node.layer === 'interaction') return '#a78bfa';
    return stringToColor(node.category || 'Semantic');
  };

  const createTextSprite = (text: string, fontSize: number, color: string, scale: number) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const safeText = text.length > 36 ? `${text.slice(0, 33)}...` : text;
    const font = `Bold ${fontSize}px Arial`;
    if (context) {
      context.font = font;
      const metrics = context.measureText(safeText);
      canvas.width = metrics.width + 40;
      canvas.height = fontSize + 40;
      context.font = font;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.strokeStyle = 'rgba(0,0,0, 0.9)';
      context.lineWidth = 4;
      context.strokeText(safeText, canvas.width / 2, canvas.height / 2);
      context.fillStyle = color;
      context.fillText(safeText, canvas.width / 2, canvas.height / 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMaterial = new THREE.SpriteMaterial({ map: texture, depthTest: false });
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.renderOrder = 99;
    const aspectRatio = (canvas.width || 1) / (canvas.height || 1);
    sprite.scale.set(scale * aspectRatio, scale, 1);
    return sprite;
  };

  const nodeThreeObject = useCallback((node: any) => {
    const group = new THREE.Group();
    if (!node) return group;
    const color = layerColor(node);
    const confidence = typeof node.uncertainty?.confidence === 'number' ? node.uncertainty.confidence : 0.72;
    const radius = (node.val || 20) * 2;
    const geometry = new THREE.SphereGeometry(radius, 32, 32);
    const material = new THREE.MeshLambertMaterial({
      color,
      emissive: new THREE.Color(color).multiplyScalar(node.layer === 'epistemic' || node.stale ? 0.25 : 0.12),
      transparent: true,
      opacity: Math.max(0.48, Math.min(0.96, 0.42 + confidence * 0.54))
    });
    group.add(new THREE.Mesh(geometry, material));

    if (confidence < 0.55 || node.kind === 'uncertainty' || node.stale) {
      const haloGeometry = new THREE.TorusGeometry(radius * 1.25, Math.max(2, radius * 0.05), 8, 48);
      const haloMaterial = new THREE.MeshBasicMaterial({
        color: node.stale ? '#f59e0b' : '#fb7185',
        transparent: true,
        opacity: 0.72
      });
      const halo = new THREE.Mesh(haloGeometry, haloMaterial);
      halo.rotation.x = Math.PI / 2;
      group.add(halo);
    }

    if (node.visitStatus === 'pinned' || node.visitStatus === 'visited') {
      const ringGeometry = new THREE.TorusGeometry(radius * 1.55, Math.max(2, radius * 0.04), 8, 64);
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: node.visitStatus === 'pinned' ? '#22d3ee' : '#ffffff',
        transparent: true,
        opacity: node.visitStatus === 'pinned' ? 0.8 : 0.4
      });
      group.add(new THREE.Mesh(ringGeometry, ringMaterial));
    }

    if (node.label) {
      const sprite = createTextSprite(node.label, 48, '#ffffff', radius * 1.5);
      sprite.position.y = radius + radius * 0.4;
      group.add(sprite);
    }
    return group;
  }, []);

  const linkThreeObject = useCallback((link: any) => {
    if (!link || !link.relation) return new THREE.Group();
    const color = link.stale
      ? '#f59e0b'
      : link.layer === 'epistemic'
        ? '#facc15'
        : link.layer === 'interaction'
          ? '#c4b5fd'
          : '#ffffff';
    return createTextSprite(link.relation, 46, color, 38);
  }, []);

  const linkPositionUpdate = useCallback((sprite: any, { start, end }: any) => {
    if (!sprite || !start || !end) return;
    sprite.position.set(
      start.x + (end.x - start.x) / 2,
      start.y + (end.y - start.y) / 2,
      start.z + (end.z - start.z) / 2
    );
  }, []);

  if (!mounted) return null;

  return (
    <ForceGraph3D
      ref={fgRef}
      width={width}
      height={height}
      graphData={data}
      backgroundColor="rgba(0,0,0,0)"
      showNavInfo={false}
      warmupTicks={20}
      cooldownTicks={120}
      nodeThreeObject={nodeThreeObject}
      nodeThreeObjectExtend={false}
      onNodeClick={onNodeClick}
      onNodeHover={onNodeHover}
      onLinkClick={(link: any) => {
        if (onLinkClick) onLinkClick(link as GraphLink);
      }}
      linkWidth={(link: any) => Math.max(3, Math.round((link.weight || link.uncertainty?.confidence || 0.55) * 10))}
      linkColor={(link: any) => {
        if (link.stale) return 'rgba(245, 158, 11, 0.9)';
        if (link.layer === 'epistemic') return 'rgba(250, 204, 21, 0.9)';
        if (link.layer === 'interaction') return 'rgba(196, 181, 253, 0.75)';
        return 'rgba(255, 255, 255, 0.86)';
      }}
      linkDirectionalParticles={(link: any) => (link.stale ? 0 : 2)}
      linkDirectionalParticleSpeed={0.004}
      linkThreeObject={linkThreeObject}
      linkThreeObjectExtend
      linkPositionUpdate={linkPositionUpdate}
    />
  );
};

export default React.memo(Graph3D);
