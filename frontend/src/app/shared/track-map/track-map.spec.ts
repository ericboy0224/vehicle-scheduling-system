import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createEdges, createNodes, Vflow } from 'ngx-vflow';

@Component({
  imports: [Vflow],
  template: `
    <vflow [nodes]="nodes" [edges]="edges" [nodesDraggable]="false">
      <div *vNode="let ctx of nodes" class="box">
        {{ ctx.node.id }}
        <span vHandle handleType="source" position="right"></span>
        <span vHandle handleType="target" position="left"></span>
      </div>
      <svg:g *vEdge="let ctx of edges" class="line">
        <svg:path [attr.d]="ctx.path()" />
      </svg:g>
    </vflow>
  `,
})
class SmallMap {
  readonly nodes = createNodes([
    { id: 'Y', point: { x: 0, y: 0 }, width: 98, height: 26 },
    { id: 'P1A', point: { x: 200, y: 0 }, width: 98, height: 26 },
  ]);
  readonly edges = createEdges([{ id: 'B1', source: 'Y', target: 'P1A' }]);
}

describe('ngx-vflow', () => {
  it('should render a small map', async () => {
    const fixture = TestBed.createComponent(SmallMap);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect([...element.querySelectorAll('.box')].map((box) => box.textContent?.trim())).toEqual([
      'Y',
      'P1A',
    ]);
    expect(element.querySelectorAll('.line')).toHaveLength(1);
  });
});
