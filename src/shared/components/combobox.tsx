import { Input } from '@kore-io/design';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';

export interface ComboboxOption {
  id: string;
  label: string;
  /** A segunda linha da opção (ex.: o e-mail). */
  description?: string;
}

export interface ComboboxProps {
  /** O id do campo, para o rótulo. */
  id: string;
  /** O texto do campo: o que a pessoa digita ou o nome escolhido. */
  value: string;
  onValueChange: (value: string) => void;
  /** As opções do texto de agora; a busca é de quem usa. */
  options: ComboboxOption[];
  selectedId?: string | undefined;
  onSelect: (option: ComboboxOption) => void;
  /** Ao sair do campo ou no Esc: quem usa devolve o texto do que está escolhido. */
  onDismiss: () => void;
  /** O que o quadro diz abaixo das opções, ou sozinho (a ajuda, o vazio ou a falha). */
  message?: string | undefined;
  /** O que o leitor de tela ouve com a lista aberta (o total ou a mensagem). */
  announcement: string;
  /** O nome da lista para o leitor de tela. */
  listLabel: string;
  placeholder?: string;
  maxLength?: number;
}

/**
 * Campo com busca e lista de sugestões, no padrão Combobox do ARIA (a lib não tem um; no app,
 * como a tabela de dados, decisões 321 e 388): o foco fica no campo, as setas andam pela
 * lista, o Enter escolhe e o Esc fecha.
 */
export function Combobox({
  id,
  value,
  onValueChange,
  options,
  selectedId,
  onSelect,
  onDismiss,
  message,
  announcement,
  listLabel,
  placeholder,
  maxLength,
}: ComboboxProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listed = open && options.length > 0;
  // A lista pode encolher com a busca: a opção marcada some junto.
  const current = listed && active < options.length ? active : -1;
  const optionId = (position: number) => `${listId}-${position}`;

  useEffect(() => {
    if (current < 0) return;
    document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [current, listId]);

  function choose(option: ComboboxOption) {
    onSelect(option);
    setOpen(false);
    setActive(-1);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(Math.max(0, Math.min(current + step, options.length - 1)));
      return;
    }
    const option = options[current];
    if (event.key === 'Enter' && option) {
      event.preventDefault();
      choose(option);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      onDismiss();
    }
  }

  return (
    <div className="kore-combobox">
      <Input
        id={id}
        role="combobox"
        aria-expanded={listed}
        aria-autocomplete="list"
        {...(listed && { 'aria-controls': listId })}
        {...(current >= 0 && { 'aria-activedescendant': optionId(current) })}
        autoComplete="off"
        spellCheck={false}
        value={value}
        {...(placeholder !== undefined && { placeholder })}
        {...(maxLength !== undefined && { maxLength })}
        // Ao entrar, o nome escolhido fica selecionado: digitar troca.
        onFocus={(event) => {
          event.target.select();
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
          onDismiss();
        }}
        onChange={(event) => {
          setOpen(true);
          setActive(-1);
          onValueChange(event.target.value);
        }}
        onKeyDown={keyDown}
      />
      {open && (listed || message !== undefined) && (
        <div className="kore-combobox__popup">
          {listed && (
            <ul id={listId} role="listbox" aria-label={listLabel} className="kore-combobox__list">
              {options.map((option, position) => (
                // O teclado fica no campo (aria-activedescendant); a opção só recebe o ponteiro.
                <li
                  key={option.id}
                  id={optionId(position)}
                  role="option"
                  aria-selected={option.id === selectedId}
                  className={`kore-combobox__option${
                    position === current ? ' kore-combobox__option--active' : ''
                  }`}
                  // Sem isto, o clique tira o foco do campo e fecha a lista antes de escolher.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  <span className="kore-combobox__label">{option.label}</span>
                  {option.description !== undefined && (
                    <span className="kore-combobox__description">{option.description}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {message !== undefined && (
            // Para o leitor de tela, a mensagem vem pela região viva, abaixo.
            <p className="kore-combobox__message" aria-hidden="true">
              {message}
            </p>
          )}
        </div>
      )}
      <p role="status" className="kore-combobox__announcement">
        {open ? announcement : ''}
      </p>
    </div>
  );
}
