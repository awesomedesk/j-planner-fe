import type { AppDispatch } from '@store/store';
import { setViewMode } from '@store/slices/calendarSlice';
import { fetchSettings } from '@store/slices/settingsSlice';
import { loadLastView, resolveStartView } from '@utils/storage/lastViewStorage';

/** 설정을 받아 색 테마와 처음 화면(US-27, D-029·030)까지 정한다. 못 받으면 기본값 그대로 (안내 없음) */
export const loadSettings = (dispatch: AppDispatch): Promise<void> =>
  dispatch(fetchSettings())
    .unwrap()
    .then((settings) => void dispatch(setViewMode(resolveStartView(settings.startView, loadLastView()))))
    .catch(() => undefined);
