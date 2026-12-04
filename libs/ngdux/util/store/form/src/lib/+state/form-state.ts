import { AbstractType, EnvironmentProviders, InjectionToken, Provider, inject } from '@angular/core';
import { FormNotificationService, FormService } from '@ngdux/data-model-common';
import { KeyedStates, KeyedStatesOptions, provideKeyedStates } from '@ngdux/store-common';
import { provideEffects } from '@ngrx/effects';
import { Action, createFeatureSelector, provideState, Store } from '@ngrx/store';
import { FormFacade, FormState } from '../models/form.model';
import { createFormActions } from './form-actions';
import { createFormEffects } from './form-effects';
import { createFormFacade, provideFormFacade } from './form-facade';
import { createFormReducer } from './form-reducer';
import { createFormSelectors } from './form-selectors';

export function createFormState<DTO, ERROR, CREATE_DTO = DTO>(featureName: string) {
  const actions = createFormActions<DTO, ERROR, CREATE_DTO>(featureName);
  const reducer = createFormReducer(actions);
  const getState = createFeatureSelector<FormState<DTO, ERROR>>(featureName);
  const selectors = createFormSelectors(getState);

  return {
    actions,
    reducer: (state: FormState<DTO, ERROR>, action: Action): FormState<DTO, ERROR> => reducer(state, action),
    selectors,
  };
}

export function provideFormState<DTO, ERROR, CREATE_DTO = DTO>(
  featureKey: string,
  facadeToken: InjectionToken<FormFacade<DTO, ERROR, CREATE_DTO>>,
  service: AbstractType<FormService<DTO, CREATE_DTO>>,
  notificationService: AbstractType<FormNotificationService<ERROR>>,
): (Provider | EnvironmentProviders)[] {
  const { actions, selectors, reducer } = createFormState<DTO, ERROR, CREATE_DTO>(featureKey);

  return [
    provideState(featureKey, reducer),
    provideFormFacade(facadeToken, actions, selectors),
    provideEffects([
      createFormEffects(
        actions,
        () => inject(service),
        () => inject(notificationService),
      ),
    ]),
    service as Provider,
    notificationService as Provider,
  ];
}

export type KeyedFormStates<DTO, ERROR, CREATE_DTO = DTO> = KeyedStates<FormFacade<DTO, ERROR, CREATE_DTO>>;

/**
 * Like {@link provideFormState}, but with one form state per key, created at runtime:
 * `inject(token).get(key)` returns the facade of the state with the feature key `${featureName}.${key}`.
 */
export function provideKeyedFormState<DTO, ERROR, CREATE_DTO = DTO>(
  featureName: string,
  token: InjectionToken<KeyedFormStates<DTO, ERROR, CREATE_DTO>>,
  service: AbstractType<FormService<DTO, CREATE_DTO>>,
  notificationService: AbstractType<FormNotificationService<ERROR>>,
  options?: KeyedStatesOptions,
): Provider[] {
  return [
    provideKeyedStates(
      featureName,
      token,
      featureKey => {
        const { actions, selectors, reducer } = createFormState<DTO, ERROR, CREATE_DTO>(featureKey);
        return {
          reducer,
          effects: [
            createFormEffects(
              actions,
              () => inject(service),
              () => inject(notificationService),
            ),
          ],
          facade: createFormFacade(actions, selectors, inject(Store)),
        };
      },
      options,
    ),
    service as Provider,
    notificationService as Provider,
  ];
}
