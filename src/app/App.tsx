import { useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { getLocalDateString } from '../domain/calculations';
import type { MealType } from '../domain/types';
import { FoodSearchView } from '../features/food-search/FoodSearchView';
import { SettingsView } from '../features/settings/SettingsView';
import { TodayView } from '../features/today/TodayView';
import { WeightView } from '../features/weight/WeightView';
import type { AppRoute } from './routes';
import { useOnlineStatus } from './useOnlineStatus';

export function App() {
  const [activeRoute, setActiveRoute] = useState<AppRoute>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateString());
  const [selectedMeal, setSelectedMeal] = useState<MealType>('breakfast');
  const isOnline = useOnlineStatus();

  function handleOpenAddFood(meal: MealType) {
    setSelectedMeal(meal);
    setActiveRoute('search');
  }

  return (
    <LayoutShell activeRoute={activeRoute} onNavigate={setActiveRoute} isOnline={isOnline}>
      {activeRoute === 'today' && (
        <TodayView
          selectedDate={selectedDate}
          onChangeDate={setSelectedDate}
          onOpenAddFood={handleOpenAddFood}
        />
      )}

      {activeRoute === 'search' && (
        <FoodSearchView
          selectedDate={selectedDate}
          selectedMeal={selectedMeal}
          onChangeMeal={setSelectedMeal}
          isOnline={isOnline}
        />
      )}

      {activeRoute === 'weight' && <WeightView />}

      {activeRoute === 'more' && (
        <SettingsView
          selectedDate={selectedDate}
          onTemplateApplied={() => setActiveRoute('today')}
        />
      )}
    </LayoutShell>
  );
}

export default App;
