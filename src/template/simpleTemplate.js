// src/template/simpleTemplate.js

/**
 * Simple template model for legal documents.
 * Stores template data in Supabase and provides placeholder handling.
 */
import { supabase } from '../../supabase-config.js';
import { detectarPlaceholders } from '../lib/peticao.js';

export class Template {
  constructor({ id, nome, categoria, descricao, conteudo_html }) {
    this.id = id;
    this.nome = nome;
    this.categoria = categoria;
    this.descricao = descricao;
    this.conteudo_html = conteudo_html;
    this.placeholders = detectarPlaceholders(conteudo_html);
  }

  static async load(id) {
    const { data, error } = await supabase
      .from('modelos_peticao')
      .select('*')
      .eq('id', id)
      .single();
    if (error) throw error;
    return new Template(data);
  }

  static async create({ nome, categoria, descricao, conteudo_html }) {
    const { data, error } = await supabase
      .from('modelos_peticao')
      .insert({ nome, categoria, descricao, conteudo_html })
      .select()
      .single();
    if (error) throw error;
    return new Template(data);
  }

  async save() {
    const { error } = await supabase
      .from('modelos_peticao')
      .update({
        nome: this.nome,
        categoria: this.categoria,
        descricao: this.descricao,
        conteudo_html: this.conteudo_html,
      })
      .eq('id', this.id);
    if (error) throw error;
    this.placeholders = detectarPlaceholders(this.conteudo_html);
  }
}
