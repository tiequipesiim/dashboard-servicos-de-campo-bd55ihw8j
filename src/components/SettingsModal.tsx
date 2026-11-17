import { useEffect, useState } from 'react'
import { CheckCircle2, Eye, EyeOff, Loader2, PlugZap, Radio, X } from 'lucide-react'

import { useFieldData } from '@/contexts/FieldDataContext'
import { dispararSincronizacao, salvarConfiguracao } from '@/services/fieldData'
import { useToast } from '@/hooks/use-toast'

interface SettingsModalProps {
  aberto: boolean
  aoAlterar: (aberto: boolean) => void
}

export function SettingsModal({ aberto, aoAlterar }: SettingsModalProps) {
  const { config, recarregarStatus, atualizar } = useFieldData()
  const { toast } = useToast()
  const [apiKey, setApiKey] = useState('')
  const [userAgent, setUserAgent] = useState('AppEscritorio/1.0')
  const [intervalo, setIntervalo] = useState(30)
  const [mostrarChave, setMostrarChave] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erros, setErros] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!aberto) return
    setUserAgent(config.user_agent || 'AppEscritorio/1.0')
    setIntervalo(config.intervalo_segundos || 30)
    setApiKey('')
    setErros({})
  }, [aberto, config])

  if (!aberto) return null

  const validar = () => {
    const proximos: Record<string, string> = {}
    if (!apiKey.trim())
      proximos.api_key = config.conectado
        ? 'Informe uma nova chave para substituir a configuração atual.'
        : 'Informe a chave de API do Field Control.'
    if (!userAgent.trim()) proximos.user_agent = 'Informe a identificação da aplicação.'
    if (intervalo < 10 || intervalo > 600)
      proximos.intervalo_segundos = 'Use um intervalo entre 10 e 600 segundos.'
    setErros(proximos)
    return Object.keys(proximos).length === 0
  }

  const salvar = async () => {
    if (!validar()) return
    setSalvando(true)
    try {
      await salvarConfiguracao({
        api_key: apiKey.trim(),
        user_agent: userAgent.trim(),
        intervalo_segundos: intervalo,
      })
      await recarregarStatus()
      void dispararSincronizacao().finally(() => void atualizar())
      toast({
        title: 'Conectado com sucesso',
        description: 'A sincronização com o Field Control foi iniciada.',
      })
      aoAlterar(false)
    } catch (erro) {
      const falha = erro as Error & { fields?: Record<string, string> }
      setErros(
        falha.fields?.api_key ? falha.fields : { api_key: 'Chave inválida ou sem permissão.' },
      )
    } finally {
      setSalvando(false)
    }
  }

  const ultimoSync = config.ultimo_sync
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(config.ultimo_sync),
      )
    : 'Ainda não sincronizado'

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => aoAlterar(false)}>
      <section
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(evento) => evento.stopPropagation()}
      >
        <button
          className="icon-button settings-modal__close"
          onClick={() => aoAlterar(false)}
          aria-label="Fechar configurações"
        >
          <X size={18} />
        </button>
        <div className="settings-modal__brand">
          <PlugZap size={24} />
        </div>
        <h2 id="settings-title">Configurações de API</h2>
        <p className="settings-modal__intro">
          Conecte o painel à sua conta Field Control. A chave fica protegida no servidor e nunca
          retorna ao navegador.
        </p>

        <div className="connection-status">
          <span
            className={
              config.conectado
                ? 'status-badge status-badge--connected'
                : 'status-badge status-badge--demo'
            }
          >
            {config.conectado ? <CheckCircle2 size={14} /> : <Radio size={14} />}
            {config.conectado ? 'Conectado' : 'Modo demonstração'}
          </span>
          <span>
            <strong>Último sync:</strong> {ultimoSync}
          </span>
        </div>

        <div className="form-field">
          <label htmlFor="field-api-key">Chave de API do Field Control (X-Api-Key)</label>
          <div className="input-with-action">
            <input
              id="field-api-key"
              type={mostrarChave ? 'text' : 'password'}
              value={apiKey}
              placeholder={
                config.conectado ? '•••••••• (substituir chave)' : 'Cole sua chave de API'
              }
              onChange={(evento) => {
                setApiKey(evento.target.value)
                setErros((atual) => ({ ...atual, api_key: '' }))
              }}
              aria-invalid={Boolean(erros.api_key)}
            />
            <button
              type="button"
              onClick={() => setMostrarChave((valor) => !valor)}
              aria-label={mostrarChave ? 'Ocultar chave' : 'Mostrar chave'}
            >
              {mostrarChave ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {erros.api_key ? <p className="field-error">{erros.api_key}</p> : null}
        </div>

        <div className="form-field">
          <label htmlFor="field-user-agent">User-Agent</label>
          <input
            id="field-user-agent"
            value={userAgent}
            onChange={(evento) => {
              setUserAgent(evento.target.value)
              setErros((atual) => ({ ...atual, user_agent: '' }))
            }}
            aria-invalid={Boolean(erros.user_agent)}
          />
          <p className="field-hint">Identifica esta integração nas requisições à API.</p>
          {erros.user_agent ? <p className="field-error">{erros.user_agent}</p> : null}
        </div>

        <div className="form-field">
          <label htmlFor="field-intervalo">Intervalo de atualização automática (em segundos)</label>
          <input
            id="field-intervalo"
            type="number"
            min={10}
            max={600}
            value={intervalo}
            onChange={(evento) => {
              setIntervalo(Number(evento.target.value))
              setErros((atual) => ({ ...atual, intervalo_segundos: '' }))
            }}
            aria-invalid={Boolean(erros.intervalo_segundos)}
          />
          {erros.intervalo_segundos ? (
            <p className="field-error">{erros.intervalo_segundos}</p>
          ) : null}
        </div>

        <button
          className="primary-button settings-modal__submit"
          onClick={salvar}
          disabled={salvando}
        >
          {salvando ? <Loader2 className="spin" size={18} /> : <PlugZap size={18} />}
          {salvando ? 'Validando conexão…' : 'Salvar e Conectar'}
        </button>
        <p className="settings-modal__security">
          A chave é enviada diretamente ao backend seguro e não é armazenada neste dispositivo.
        </p>
      </section>
    </div>
  )
}
