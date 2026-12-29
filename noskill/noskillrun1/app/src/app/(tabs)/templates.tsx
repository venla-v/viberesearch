import { useShallow } from 'zustand/react/shallow';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { strings } from '../../i18n';
import { actions, exerciseName, liveTemplates, useStore } from '../../store/store';
import { Body, Button, Card, Field, Heading, IconButton, ListRow, Screen } from '../../ui/components';
import { confirm } from '../../ui/dialogs';
import { useTheme } from '../../ui/theme';
import { showToast } from '../../ui/toast';

const s = strings.templates;

export default function Templates() {
  const templates = useStore(useShallow(liveTemplates));
  const custom = useStore((st) => st.customExercises);
  const active = useStore((st) => st.active);
  const theme = useTheme();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = () => {
    try {
      const t = actions.createTemplate(name);
      setName('');
      setError(null);
      router.push(`/template/${t.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (id: string, tName: string) => {
    const ok = await confirm({
      title: s.deleteConfirmTitle,
      message: s.deleteConfirm(tName),
      confirmLabel: strings.common.delete,
      cancelLabel: strings.common.cancel,
      destructive: true,
    });
    if (!ok) return;
    const t = useStore.getState().templates.find((x) => x.id === id);
    actions.deleteTemplate(id);
    if (t) showToast(s.deleted, () => actions.restoreTemplate(t));
  };

  return (
    <Screen>
      <Card>
        <Heading>{s.new}</Heading>
        <Field
          testID="new-template-name"
          label={s.newName}
          placeholder={s.namePlaceholder}
          value={name}
          onChangeText={setName}
          error={error}
          onSubmitEditing={create}
          returnKeyType="done"
        />
        <Button testID="create-template" icon="add" label={s.new} onPress={create} disabled={!name.trim()} />
      </Card>

      {templates.length === 0 ? (
        <Body muted>{s.empty}</Body>
      ) : (
        templates.map((t) => (
          <Card key={t.id} style={{ paddingVertical: 8 }}>
            <ListRow
              title={t.name}
              subtitle={
                t.exercises.length
                  ? t.exercises.map((e) => exerciseName({ customExercises: custom }, e.exerciseId)).join(', ')
                  : s.noExercises
              }
              onPress={() => router.push(`/template/${t.id}`)}
              accessibilityLabel={`${s.edit}: ${t.name}`}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 4 }}>
              <Button
                compact
                icon="play"
                label={s.start}
                accessibilityLabel={`${s.start}: ${t.name}`}
                disabled={!!active}
                onPress={() => {
                  actions.startWorkout(t.id);
                  router.push('/workout');
                }}
                style={{ marginRight: 'auto' }}
              />
              <IconButton icon="create-outline" label={`${s.edit}: ${t.name}`} onPress={() => router.push(`/template/${t.id}`)} />
              <IconButton
                icon="copy-outline"
                label={`${s.duplicate}: ${t.name}`}
                onPress={() => {
                  const c = actions.duplicateTemplate(t.id);
                  if (c) showToast(s.duplicated(c.name));
                }}
              />
              <IconButton icon="trash-outline" color={theme.danger} label={`${strings.common.delete}: ${t.name}`} onPress={() => remove(t.id, t.name)} />
            </View>
          </Card>
        ))
      )}
      <Button variant="ghost" icon="library-outline" label={strings.picker.title} onPress={() => router.push('/exercises?mode=browse')} />
    </Screen>
  );
}
