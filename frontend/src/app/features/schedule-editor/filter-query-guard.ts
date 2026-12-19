import { inject } from '@angular/core';
import { type CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { editQueryOf, filterQueryOf, normalQuery } from '../../domain/filter';

export const filterQueryGuard: CanActivateFn = (route) => {
  const normal = normalQuery(filterQueryOf(route.queryParamMap));
  if (normal === null) {
    return true;
  }
  const path = route.pathFromRoot.flatMap((step) => step.url.map((part) => part.path));
  const target = inject(Router).createUrlTree(['/', ...path], {
    queryParams: { ...normal, edit: editQueryOf(route.queryParamMap) },
  });
  return new RedirectCommand(target, { replaceUrl: true });
};
